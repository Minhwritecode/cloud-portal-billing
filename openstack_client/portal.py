from datetime import datetime, timezone
from uuid import uuid4

from openstack.exceptions import SDKException
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, NotFound

from database.storage import db
from openstack_client.connection import get_connection


MOCK_CATALOG = {
    'flavors': [
        dict(id=name, name=name, vcpus=cpu, ramMb=ram, diskGb=disk)
        for name, cpu, ram, disk in [
            ('m1.tiny', 1, 512, 1),
            ('m1.small', 1, 2048, 20),
            ('m1.medium', 2, 4096, 40),
            ('m1.large', 4, 8192, 80),
            ('c2.xlarge', 8, 16384, 160),
        ]
    ],
    'images': [dict(id='cirros', name='CirrOS')],
    'networks': [dict(id='private', name='private')],
}


def check_action(status, action):
    required = {'start': 'SHUTOFF', 'stop': 'ACTIVE'}
    if action not in ('start', 'stop', 'delete'):
        raise BadRequest('Thao tác VM không hợp lệ.')
    if action in required and status != required[action]:
        raise Conflict(f'Thao tác {action} yêu cầu VM ở trạng thái {required[action]}.')


class MockCloud:
    def __init__(self, scope):
        self.scope = scope

    def catalog(self):
        return MOCK_CATALOG

    def list(self):
        return [self._vm(row) for row in db().execute('SELECT * FROM mock_vms WHERE scope=?', (self.scope,))]

    @staticmethod
    def _vm(row):
        created_at = row['created_at'] if 'created_at' in row.keys() and row['created_at'] else None
        return dict(
            id=row['id'],
            name=row['name'],
            status=row['status'],
            flavor=row['flavor'],
            image=row['image'],
            networkId=row['network'],
            addresses=[],
            attachedVolumeGb=0,
            floatingIp=False,
            createdAt=created_at or datetime.now(timezone.utc).isoformat(),
        )

    def get(self, vm_id):
        row = db().execute('SELECT * FROM mock_vms WHERE scope=? AND id=?', (self.scope, vm_id)).fetchone()
        if row is None:
            raise NotFound('Không tìm thấy VM trong project.')
        return self._vm(row)

    def create(self, name, image, flavor, network):
        vm_id = str(uuid4())
        created_at = datetime.now(timezone.utc).isoformat()
        with db():
            db().execute(
                'INSERT INTO mock_vms(id, scope, name, flavor, image, network, status, created_at) '
                'VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                (vm_id, self.scope, name, flavor, image, network, 'ACTIVE', created_at),
            )
        return self.get(vm_id)

    def action(self, vm_id, action):
        with db():
            db().execute('BEGIN IMMEDIATE')
            check_action(self.get(vm_id)['status'], action)
            if action == 'delete':
                db().execute('DELETE FROM mock_vms WHERE scope=? AND id=?', (self.scope, vm_id))
            else:
                status = 'ACTIVE' if action == 'start' else 'SHUTOFF'
                db().execute('UPDATE mock_vms SET status=? WHERE scope=? AND id=?', (status, self.scope, vm_id))

    def console(self, vm_id):
        return 'Mock console · ' + self.get(vm_id)['name']


class RealCloud:
    def __init__(self, conn, project_id):
        if conn.current_project_id != project_id:
            raise Forbidden('Cloud không thuộc project đã đăng ký.')
        self.conn = conn
        self.project_id = project_id

    def catalog(self):
        return {
            'images': [dict(id=i.id, name=i.name) for i in self.conn.image.images(status='active')],
            'flavors': [
                dict(id=f.id, name=f.name, vcpus=f.vcpus, ramMb=f.ram, diskGb=f.disk)
                for f in self.conn.compute.flavors()
            ],
            'networks': [dict(id=n.id, name=n.name) for n in self.conn.network.networks(status='ACTIVE')],
        }

    def _owned(self, vm_id):
        server = self.conn.compute.get_server(vm_id)
        if server.project_id != self.project_id:
            raise NotFound('Không tìm thấy VM trong project.')
        return server

    def _volume_size(self, volume_id, volume_sizes=None):
        if volume_sizes is not None and volume_id in volume_sizes:
            return volume_sizes[volume_id]
        try:
            vol = self.conn.block_storage.get_volume(volume_id)
            return getattr(vol, 'size', 0) or 0
        except SDKException:
            return 0

    def _vm(self, server, flavor_names=None, volume_sizes=None):
        addr_map = server.addresses or {}
        addresses = [ip for ips in addr_map.values() for ip in ips]
        first_net_name = next(iter(addr_map.keys()), '')
        flavor = server.flavor or {}
        name = flavor.get('original_name')
        if not name and flavor.get('id'):
            fid = flavor['id']
            if flavor_names is not None and fid in flavor_names:
                name = flavor_names[fid]
            else:
                try:
                    name = self.conn.compute.get_flavor(fid).name
                except SDKException:
                    name = fid
        attached_gb = sum(
            self._volume_size(v['id'], volume_sizes)
            for v in (server.attached_volumes or [])
            if isinstance(v, dict) and v.get('id')
        )
        return dict(
            id=server.id,
            name=server.name,
            status=server.status,
            flavor=name,
            image=(server.image or {}).get('id') if server.image else None,
            networkId=first_net_name,
            addresses=[ip['addr'] for ip in addresses if isinstance(ip, dict) and ip.get('addr')],
            attachedVolumeGb=attached_gb,
            floatingIp=any(ip.get('OS-EXT-IPS:type') == 'floating' for ip in addresses),
            floatingIpAddress=next(
                (ip['addr'] for ip in addresses if ip.get('OS-EXT-IPS:type') == 'floating'),
                None,
            ),
            createdAt=getattr(server, 'created_at', None) or datetime.now(timezone.utc).isoformat(),
        )

    def list(self):
        servers = [s for s in self.conn.compute.servers() if s.project_id == self.project_id]
        if not servers:
            return []
        need_flavors = any(
            not (s.flavor or {}).get('original_name') and (s.flavor or {}).get('id')
            for s in servers
        )
        need_volumes = any(bool(s.attached_volumes) for s in servers)
        flavor_names = {}
        if need_flavors:
            try:
                flavor_names = {f.id: f.name for f in self.conn.compute.flavors()}
            except SDKException:
                flavor_names = {}
        volume_sizes = {}
        if need_volumes:
            try:
                volume_sizes = {v.id: (v.size or 0) for v in self.conn.block_storage.volumes()}
            except SDKException:
                volume_sizes = None
        return [self._vm(s, flavor_names=flavor_names, volume_sizes=volume_sizes) for s in servers]

    def get(self, vm_id):
        return self._vm(self._owned(vm_id))

    def create(self, name, image, flavor, network):
        server = self.conn.compute.create_server(
            name=name,
            image_id=image,
            flavor_id=flavor,
            networks=[{'uuid': network}],
        )
        return dict(id=server.id, name=name, status=server.status or 'BUILD')

    def action(self, vm_id, action):
        server = self._owned(vm_id)
        check_action(server.status, action)
        compute = self.conn.compute
        {'stop': compute.stop_server, 'start': compute.start_server, 'delete': compute.delete_server}[action](server)

    def console(self, vm_id):
        return self.conn.compute.get_server_console_output(self._owned(vm_id), length=80)['output']


def get_backend(project):
    from flask import g
    if project['mode'] == 'mock':
        return MockCloud(project['scope'])
    if 'cloud_connections' not in g:
        g.cloud_connections = {}
    cloud = project['cloud']
    if cloud not in g.cloud_connections:
        g.cloud_connections[cloud] = get_connection(cloud)
    return RealCloud(g.cloud_connections[cloud], project['project_id'])
