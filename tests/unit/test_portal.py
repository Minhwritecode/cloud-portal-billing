from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest

from billing.worker import charge, run_once
from run import create_app


@pytest.fixture()
def portal(tmp_path):
    app = create_app({'TESTING': True, 'OPENSTACK_MODE': 'mock', 'DATABASE_URL': f'sqlite:///{tmp_path}/lab.db'})
    for name in ('alpha', 'beta'):
        result = app.test_cli_runner().invoke(args=['add-user', name, '--project', name],
                                              input='test-pass\ntest-pass\n')
        assert result.exit_code == 0, result.output
    return app


HEADERS = {'X-Portal-Request': '1'}


def login(app, name):
    client = app.test_client()
    assert client.post('/api/login', json=dict(username=name, password='test-pass'), headers=HEADERS).status_code == 200
    return client


def test_tenants_and_persistent_billing(portal):
    a, b = login(portal, 'alpha'), login(portal, 'beta')
    assert portal.test_client().get('/api/vms').status_code == 401
    data = dict(name='demo', imageId='cirros', flavorId='m1.tiny', networkId='private', project='beta')
    assert a.post('/api/vms', json=data).status_code == 403
    assert a.post('/api/vms', json={**data, 'imageId': 'missing'}, headers=HEADERS).status_code == 400
    vm = a.post('/api/vms', json=data, headers=HEADERS)
    assert vm.status_code == 201
    url = '/api/vms/' + vm.json['id']
    assert b.get('/api/vms?project=alpha').json == []
    assert b.get(url).status_code == b.get(url + '/console').status_code == 404
    for action in ('start', 'stop', 'delete'):
        assert b.post(url+'/actions', json={'action': action}, headers=HEADERS).status_code == 404
    now = datetime(2026, 1, 1, 0, tzinfo=timezone.utc)

    def cycle(t):
        with portal.app_context():
            return run_once(t)

    with ThreadPoolExecutor(2) as pool:
        assert sum(pool.map(cycle, [now, now])) == 1
    assert a.post(url+'/actions', json={'action': 'stop'}, headers=HEADERS).status_code == 202
    assert a.get(url).json['status'] == 'SHUTOFF'
    assert cycle(now) == 0
    assert cycle(now + timedelta(hours=1)) == 1
    assert a.post(url+'/actions', json={'action': 'start'}, headers=HEADERS).status_code == 202
    assert a.get(url).json['status'] == 'ACTIVE'
    assert a.post(url+'/actions', json={'action': 'delete'}, headers=HEADERS).status_code == 202
    assert a.get(url).status_code == 404
    assert b.get('/api/billing?project=alpha').json['totalVnd'] == 0
    restarted = create_app({'DATABASE_URL': portal.config['DATABASE_URL'], 'OPENSTACK_MODE': 'mock'})
    history = login(restarted, 'alpha').get('/api/billing').json
    assert history['totalVnd'] == 1440
    assert [e['vmStatus'] for e in history['entries']] == ['SHUTOFF', 'ACTIVE']
    assert a.post('/api/logout', headers=HEADERS).status_code == 204
    assert a.get('/api/billing').status_code == 401


@pytest.mark.parametrize(('status', 'volume', 'ip', 'expected'), [
    ('ACTIVE', 100, True, (4800, 2500, 350)), ('SHUTOFF', 40, False, (240, 1000, 0)),
    ('BUILD', 40, True, None), ('ERROR', 40, True, None),
])
def test_sample_policy(status, volume, ip, expected):
    vm = dict(status=status, flavor='sample', attachedVolumeGb=volume, floatingIp=ip)
    assert charge(vm, {'sample': 4800 if status == 'ACTIVE' else 1200}) == expected
