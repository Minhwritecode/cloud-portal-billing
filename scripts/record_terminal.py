"""Capture real OpenStack CLI and billing commands in GNOME Terminal on Ubuntu."""
import argparse
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time
from uuid import uuid4

from record_lab import ROOT, Recorder, create_app, db, get_connection, window_id

CAPTIONS = (
    'Keystone, Glance và Neutron · Kiểm tra project và danh mục',
    'Nova CLI · Tạo VM CirrOS và đọc UUID, IP, trạng thái',
    'Worker Python · Đối chiếu hai lần quét với sổ giao dịch SQLite',
    'Vòng đời VM · Tắt, xác nhận SHUTOFF, bật lại và xác nhận ACTIVE',
    'Dọn tài nguyên của lần quay và chạy bộ test Python',
)


def wait_for(path, proc, timeout):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if path.exists():
            return
        if proc.poll() is not None:
            raise RuntimeError(f'Terminal kết thúc trước {path.name}')
        time.sleep(.4)
    raise TimeoutError(path.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cloud', required=True)
    parser.add_argument('--output', type=Path, required=True)
    opts = parser.parse_args()
    dest = opts.output.resolve()
    if dest.exists():
        raise FileExistsError(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as directory, get_connection(opts.cloud) as conn:
        work = Path(directory)
        if list(conn.compute.servers()):
            raise RuntimeError('Chọn project demo trống.')
        image = next(i for i in conn.image.images(status='active') if 'cirros' in i.name.lower())
        name = 'sme-cli-' + uuid4().hex[:6]
        app = create_app(dict(DATABASE_URL=f'sqlite:///{work}/billing.db', OPENSTACK_MODE='real'))
        pw = secrets.token_urlsafe(16)
        result = app.test_cli_runner().invoke(args=['add-user','demo-cli','--cloud',opts.cloud],input=f'{pw}\n{pw}\n')
        if result.exit_code:
            raise RuntimeError('Đăng ký project demo thất bại.')
        env = {**os.environ,'GDK_BACKEND':'x11','GDK_SCALE':'1','DEMO_IMAGE':image.name}
        title = 'StrataCloud CLI ' + name
        app_id = 'org.gnome.Terminal.Strata' + uuid4().hex[:8]
        server = subprocess.Popen(['/usr/libexec/gnome-terminal-server','--app-id',app_id,
                                   '--display',env['DISPLAY']],env=env)
        terminal = None
        try:
            for _ in range(50):
                ready = subprocess.check_output(['gdbus','call','--session','--dest','org.freedesktop.DBus',
                       '--object-path','/org/freedesktop/DBus','--method','org.freedesktop.DBus.NameHasOwner',app_id])
                if b'true' in ready:
                    break
                time.sleep(.1)
            terminal = subprocess.Popen(['gnome-terminal.real','--app-id='+app_id,'--display='+env['DISPLAY'],
                       '--wait','--window','--hide-menubar','--geometry=118x28','--title='+title,'--',
                       '/bin/bash',str(ROOT/'scripts/demo_commands.sh'),str(work),opts.cloud,name,str(ROOT)],env=env)
            rec = Recorder(work)
            wait_for(work/'ready-1',terminal,40)
            xid = window_id(title)
            for n, caption in enumerate(CAPTIONS, start=1):
                wait_for(work/f'ready-{n}',terminal,60)
                with rec.scene(xid,caption):
                    (work/f'go-{n}').touch()
                    wait_for(work/f'done-{n}',terminal,600)
                print(f'GNOME Terminal · {n}/{len(CAPTIONS)} OK',flush=True)
            with app.app_context():
                row = db().execute('SELECT name,vm_id,status,compute,storage,network FROM ledger').fetchall()
                assert len(row)==1 and row[0]['name']==name and row[0]['status']=='ACTIVE'
                assert tuple(row[0])[3:]==(1200,0,0)
                assert conn.compute.find_server(row[0]['vm_id'],ignore_missing=True) is None
                print('VM đã xóa',row[0]['vm_id'],flush=True)
            rec.finish(dest)
        finally:
            if terminal is not None and terminal.poll() is None:
                terminal.terminate()
            if server.poll() is None:
                server.terminate()
            for vm in conn.compute.servers(name=name):
                if vm.name==name and vm.project_id==conn.current_project_id:
                    conn.compute.delete_server(vm)
                    conn.compute.wait_for_delete(vm,wait=180)


if __name__ == '__main__':
    main()
