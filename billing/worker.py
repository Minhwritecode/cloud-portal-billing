import argparse
import logging
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from time import sleep

from flask import current_app
from keystoneauth1.exceptions import ClientException
from openstack.exceptions import SDKException
from requests.exceptions import RequestException

from database.storage import db
from openstack_client.portal import RATES, get_backend


def charge(vm, rates=RATES):
    if vm['status'] not in {'ACTIVE', 'SHUTOFF'}:
        return None
    if vm['flavor'] not in rates:
        raise ValueError(f"Chưa có đơn giá cho flavor {vm['flavor']}.")
    ratio = Decimal('1') if vm['status'] == 'ACTIVE' else Decimal('0.2')
    compute = int((rates[vm['flavor']] * ratio).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
    return compute, vm['attachedVolumeGb'] * 25, 350 if vm['floatingIp'] else 0


def run_once(now=None):
    period = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(
        minute=0, second=0, microsecond=0).isoformat()
    projects = db().execute('SELECT * FROM projects WHERE mode=?', (current_app.config['OPENSTACK_MODE'],)).fetchall()
    inserted = 0
    for project in projects:
        try:
            vms = get_backend(project).list()
        except (SDKException, ClientException, RequestException) as exc:
            logging.error('Bỏ qua project %s ở lần quét này (%s)', project['project_id'], type(exc).__name__)
            continue
        with db():
            for vm in vms:
                try:
                    amounts = charge(vm)
                except ValueError as exc:
                    logging.warning('Bỏ qua VM %s: %s', vm['id'], exc)
                    continue
                if amounts is not None:
                    result = db().execute(
                        """INSERT INTO ledger VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                           ON CONFLICT(scope, vm_id, period) DO NOTHING""",
                        (project['scope'], vm['id'], period, vm['name'], vm['flavor'], vm['status'], *amounts))
                    inserted += result.rowcount
    return inserted


if __name__ == '__main__':
    from run import create_app
    parser = argparse.ArgumentParser()
    parser.add_argument('--loop', action='store_true')
    args = parser.parse_args()
    app = create_app()
    while True:
        with app.app_context():
            print(f'{run_once()} giao dịch mới', flush=True)
        if not args.loop:
            break
        sleep(app.config['BILLING_INTERVAL_SECONDS'])
