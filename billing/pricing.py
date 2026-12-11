from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP

from flask import current_app
from database.storage import db

RATES = {'m1.tiny': 1200, 'm1.small': 2600, 'm1.medium': 5200, 'm1.large': 10400, 'c2.xlarge': 19800}
STORAGE_RATE = 25
FLOATING_IP_RATE = 350
SHUTOFF_RATIO = Decimal('0.2')


def utc_hour(at=None):
    return (at or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(
        minute=0, second=0, microsecond=0)


def compute_price(rate, status):
    ratio = SHUTOFF_RATIO if status == 'SHUTOFF' else Decimal(1)
    return int((rate * ratio).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def effective_rates(at=None):
    prices = RATES.copy()
    rows = db().execute(
        'SELECT flavor, hourly_vnd FROM flavor_rates WHERE mode=? AND effective_hour<=? ORDER BY effective_hour',
        (current_app.config['OPENSTACK_MODE'], utc_hour(at).isoformat()))
    for row in rows:
        prices[row['flavor']] = row['hourly_vnd']
    return prices
