import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import uuid4

from flask import abort
from database.storage import db


def invoice_unbilled(project, data, vat_rate):
    """Allocate monthly ledger entries inside the caller's write transaction."""
    labels = {}
    for key in ('tenantName', 'taxCode', 'periodLabel'):
        value = data.get(key)
        if not isinstance(value, str) or not 0 < len(value.strip()) <= 150:
            abort(400, 'Điền tên doanh nghiệp, mã số thuế và tháng lập hóa đơn.')
        labels[key] = value.strip()
    if not re.fullmatch(r'[0-9]{4}-(0[1-9]|1[0-2])', labels['periodLabel']):
        abort(400, 'Chọn tháng theo định dạng YYYY-MM (UTC).')

    rows = db().execute("""
        SELECT l.* FROM ledger l LEFT JOIN invoiced_charges i USING(scope, vm_id, period)
        WHERE l.scope=? AND substr(l.period, 1, 7)=? AND i.invoice_id IS NULL
        ORDER BY l.period, l.vm_id
    """, (project['scope'], labels['periodLabel'])).fetchall()
    if not rows:
        abort(409, 'Tháng này không còn khoản phí nào chưa lập hóa đơn.')
    invoice_id = str(uuid4())
    items = []
    for row in rows:
        for category, label in [('compute', row['flavor']), ('storage', 'Volume'), ('network', 'Floating IP')]:
            amount = row[category]
            if amount:
                items.append(dict(id=str(uuid4()), category=category, quantity=1, unitLabel='kỳ',
                                  unitPriceVnd=amount, amountVnd=amount,
                                  description=f"{row['name']} · {label} · {row['status']} · {row['period']} · {row['vm_id']}"))
    db().executemany(
        'INSERT INTO invoiced_charges(scope, vm_id, period, invoice_id) VALUES (?, ?, ?, ?)',
        [(row['scope'], row['vm_id'], row['period'], invoice_id) for row in rows],
    )
    subtotal = sum(item['amountVnd'] for item in items)
    tax = int((subtotal * Decimal(str(vat_rate))).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    now = datetime.now(timezone.utc)
    return dict(id=invoice_id, invoiceNumber='SC-' + invoice_id[:8].upper(), source='ledger',
                projectName=project['project_id'], **labels, issuedAt=now.isoformat(),
                dueDate=(now + timedelta(days=14)).isoformat(), status='pending', items=items,
                subtotalVnd=subtotal, vatRate=vat_rate, vatAmountVnd=tax, totalVnd=subtotal + tax)
