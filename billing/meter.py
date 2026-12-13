from flask import current_app
from database.storage import db


def observe(scope, vms, at):
    """Record time between two nearby observations with the same billable state."""
    stamp = int(at.timestamp())
    max_gap = current_app.config['BILLING_INTERVAL_SECONDS'] * 2
    previous = {row['vm_id']: row for row in db().execute(
        'SELECT * FROM meter_samples WHERE scope=?', (scope,))}
    for vm in vms:
        old = previous.pop(vm['id'], None)
        status = vm['status']
        if old and old['observed'] >= stamp:
            continue
        elapsed = stamp - old['observed'] if old and old['status'] == status else 0
        if elapsed > max_gap:
            elapsed = 0
        db().execute("""
            INSERT INTO meter_samples(scope, vm_id, name, status, observed, active_seconds, shutoff_seconds)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(scope, vm_id) DO UPDATE SET
              name=excluded.name, status=excluded.status, observed=excluded.observed,
              active_seconds=active_seconds+excluded.active_seconds,
              shutoff_seconds=shutoff_seconds+excluded.shutoff_seconds
        """, (scope, vm['id'], vm['name'], status, stamp,
              elapsed if status == 'ACTIVE' else 0, elapsed if status == 'SHUTOFF' else 0))
    for vm_id, old in previous.items():
        if old['status'] != 'ABSENT' and old['observed'] < stamp:
            db().execute("UPDATE meter_samples SET status='ABSENT', observed=? WHERE scope=? AND vm_id=?",
                         (stamp, scope, vm_id))
