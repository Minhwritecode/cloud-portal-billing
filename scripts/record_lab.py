"""Record the existing portal against a project-scoped DevStack cloud on Linux/X11."""
import argparse
from contextlib import contextmanager
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit
from uuid import uuid4

import imageio_ffmpeg
from PIL import Image
from selenium import webdriver
from selenium.common.exceptions import NoSuchElementException, StaleElementReferenceException
from selenium.webdriver.common.by import By
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait
from werkzeug.serving import make_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from database.storage import db
from openstack_client.connection import get_connection
from run import create_app


def window_id(title):
    for _ in range(40):
        tree = subprocess.check_output(['xwininfo', '-root', '-tree'], text=True)
        for line in tree.splitlines():
            if f'"{title}' in line:
                xid = line.split()[0]
                info = subprocess.run(['xwininfo', '-id', xid], capture_output=True, text=True)
                if 'Map State: IsViewable' in info.stdout:
                    return xid
        time.sleep(.25)
    raise RuntimeError(f'Không tìm thấy cửa sổ X11: {title}')


@contextmanager
def gnome_terminal(title, command, env):
    """Limit capture to a new GNOME Terminal window on the current Ubuntu desktop."""
    app_id = 'org.gnome.Terminal.Strata' + uuid4().hex[:8]
    server = subprocess.Popen(['/usr/libexec/gnome-terminal-server', '--app-id', app_id,
                               '--display', env['DISPLAY']], env=env)
    terminal = None
    try:
        for _ in range(75):
            ready = subprocess.check_output(['gdbus', 'call', '--session', '--dest', 'org.freedesktop.DBus',
                                             '--object-path', '/org/freedesktop/DBus',
                                             '--method', 'org.freedesktop.DBus.NameHasOwner', app_id])
            if b'true' in ready:
                break
            time.sleep(.2)
        else:
            raise RuntimeError('GNOME Terminal chưa sẵn sàng trên desktop.')
        terminal = subprocess.Popen(['gnome-terminal.real', '--app-id=' + app_id, '--display=' + env['DISPLAY'],
                                     '--wait', '--window', '--hide-menubar', '--geometry=117x27',
                                     '--title=' + title, '--', *command], env=env, cwd=ROOT)
        yield window_id(title)
    finally:
        if terminal is not None and terminal.poll() is None:
            terminal.terminate()
            terminal.wait(timeout=10)
        if server.poll() is None:
            server.terminate()
            server.wait(timeout=10)


def record_business_views(driver, rec, xid, snap):
    """Exercise the project-local commercial demo using the same signed-in portal."""
    wait = WebDriverWait(driver, 45, ignored_exceptions=(StaleElementReferenceException,))

    def press(label):
        wait.until(EC.element_to_be_clickable(
            (By.XPATH, f'//button[normalize-space(.)="{label}"]'))).click()

    def field(css):
        return wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, css)))

    def replace(element, value):
        element.clear()
        element.send_keys(value)

    def photo(slug):
        driver.execute_script('window.scrollTo({top:0,behavior:"instant"})')
        time.sleep(.5)
        snap(slug + '.png')
        print('PORTAL VIEW', slug, flush=True)

    with rec.scene(xid, 'Hóa đơn mô phỏng · Lập chứng từ từ phí đã ghi cho project'):
        press('Hóa đơn & thanh toán')
        press('Xuất hóa đơn')
        field('form input')
        fields = driver.find_elements(By.CSS_SELECTOR, 'form input')
        replace(fields[0], 'Doanh nghiệp mẫu Strata')
        replace(fields[1], 'DEMO-001')
        field('form button[type=submit]').click()
        wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR, 'tbody'), 'Doanh nghiệp mẫu Strata'))
        photo('invoices')

    with rec.scene(xid, 'Kho mô phỏng · Xuất hai đơn vị và kiểm tra nhật ký'):
        press('Kho tài nguyên')
        press('Xuất kho (-2)')
        wait.until(EC.text_to_be_present_in_element((By.TAG_NAME, 'main'), 'Manual branch allocation'))
        photo('inventory')

    with rec.scene(xid, 'Báo cáo mô phỏng · Tạo lịch và xuất báo cáo theo yêu cầu'):
        press('Báo cáo')
        press('Lập lịch báo cáo')
        field('input[placeholder="Executive FinOps Digest"]').send_keys('Chi phí project SME')
        replace(driver.find_elements(By.CSS_SELECTOR, 'form input')[-1], 'finops@example.org')
        press('Lưu thay đổi')
        press('Chạy ngay')
        wait.until(EC.element_to_be_clickable((By.XPATH, '//button[normalize-space(.)="Xem dữ liệu"]')))
        photo('reports')

    with rec.scene(xid, 'Tự động hóa mô phỏng · Lưu ngưỡng cảnh báo ngân sách'):
        press('Tự động hóa')
        replace(field('#guardrail-warn-pct'), '75')
        press('Lưu chính sách')
        field('[data-testid="guardrail-feedback"]')
        photo('automation')

    with rec.scene(xid, 'Tổng quan · Đối chiếu tài nguyên, chi phí và hóa đơn mẫu'):
        press('Tổng quan')
        wait.until(EC.text_to_be_present_in_element((By.TAG_NAME, 'main'), 'Trung tâm điều hành'))
        photo('overview')


class Recorder:
    def __init__(self, work):
        self.work = work
        self.clips = []
        self.ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

    @contextmanager
    def scene(self, xid, caption):
        number = len(self.clips) + 1
        clip = self.work / f'scene-{number}.mp4'
        label = self.work / f'caption-{number}.txt'
        label.write_text(caption)
        vf = ('scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,'
              'pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x101828,setsar=1,'
              'pad=1280:780:0:0:color=0x101828,drawbox=x=0:y=720:w=8:h=60:c=0x51c5cf:t=fill,'
              f'drawtext=fontfile=/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf:textfile={label}:'
              'fontcolor=white:fontsize=23:x=28:y=731')
        proc = subprocess.Popen([self.ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
                                 '-probesize', '32', '-analyzeduration', '0', '-fpsprobesize', '0',
                                 '-thread_queue_size', '2', '-f', 'x11grab', '-draw_mouse', '0',
                                 '-framerate', '6', '-window_id', xid,
                                 '-i', os.environ['DISPLAY'], '-an', '-filter_threads', '1', '-vf', vf,
                                 '-c:v', 'libx264', '-threads', '2', '-preset', 'ultrafast', '-crf', '21',
                                 '-pix_fmt', 'yuv420p', str(clip)], stdin=subprocess.PIPE)
        try:
            time.sleep(1.5)
            yield
            time.sleep(2)
        finally:
            if proc.poll() is None:
                proc.communicate(b'q', timeout=60)
            if proc.returncode or not clip.is_file():
                raise RuntimeError(f'Ghi hình thất bại ở cảnh {number}')
        self.clips.append(clip)

    def finish(self, dest):
        playlist = self.work / 'clips.txt'
        playlist.write_text(''.join(f"file '{p.name}'\n" for p in self.clips))
        subprocess.run([self.ffmpeg, '-loglevel', 'error', '-f', 'concat', '-safe', '1', '-i', str(playlist),
                        '-c', 'copy', '-movflags', '+faststart', str(dest)], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cloud', required=True)
    parser.add_argument('--other-cloud', required=True)
    parser.add_argument('--output', type=Path, required=True, help='Thư mục mới để lưu media.')
    parser.add_argument('--horizon', required=True, help='URL dashboard của lab tin cậy.')
    parser.add_argument('--keep-vm', action='store_true',
                        help='Giữ VM của lần quay trong project, kể cả khi dừng giữa chừng.')
    args = parser.parse_args()
    dest = args.output.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    if any(dest.iterdir()):
        raise ValueError('Cần thư mục đầu ra trống.')
    name = 'sme-web-' + uuid4().hex[:6]
    os.environ.update(GDK_BACKEND='x11', MOZ_ENABLE_WAYLAND='0', GDK_SCALE='1')
    with tempfile.TemporaryDirectory() as tmp, get_connection(args.cloud) as conn:
        work = Path(tmp)
        database = f'sqlite:///{work}/lab.db'
        app = create_app({'DATABASE_URL': database, 'OPENSTACK_MODE': 'real'})
        password = secrets.token_urlsafe(20)
        for user, cloud in [('sme-demo', args.cloud), ('other-demo', args.other_cloud)]:
            result = app.test_cli_runner().invoke(args=['add-user', user, '--cloud', cloud],
                                                  input=f'{password}\n{password}\n')
            if result.exit_code:
                raise RuntimeError(f'Không đăng ký được named cloud {cloud}.')
        with app.app_context():
            assert db().execute('SELECT COUNT(*) FROM projects').fetchone()[0] == 2
        if list(conn.compute.servers()):
            raise RuntimeError('Chọn project demo trống để quay và tính cước riêng cho VM thử.')
        server = make_server('127.0.0.1', 0, app, threaded=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        rec = Recorder(work)
        options = webdriver.FirefoxOptions()
        firefox = os.getenv('FIREFOX_BIN') or '/snap/firefox/current/usr/lib/firefox/firefox'
        options.binary_location = firefox if Path(firefox).exists() else shutil.which('firefox')
        options.set_preference('signon.rememberSignons', False)
        options.set_preference('layout.css.devPixelsPerPx', '1.0')
        options.set_preference('dom.ipc.processCount', 1)
        options.set_preference('dom.ipc.processCount.webIsolated', 1)
        options.set_preference('browser.tabs.remote.autostart', False)
        options.set_preference('browser.tabs.remote.warmup.enabled', False)
        options.set_preference('layers.acceleration.disabled', True)
        options.set_preference('media.hardware-video-decoding.enabled', False)
        bundled_driver = Path(firefox).parent / 'geckodriver'
        driver_bin = str(bundled_driver) if bundled_driver.exists() else shutil.which('geckodriver')
        try:
            with webdriver.Firefox(service=Service(driver_bin), options=options) as driver:
                driver.set_window_size(1328, 912)
                wait = WebDriverWait(driver, 300, poll_frequency=1,
                                     ignored_exceptions=(NoSuchElementException, StaleElementReferenceException))

                def field(css):
                    return wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, css)))

                def button(label):
                    return wait.until(EC.element_to_be_clickable(
                        (By.XPATH, f'//button[normalize-space(.)="{label}"]')))

                def click(element):
                    driver.execute_script('const b=arguments[0];setTimeout(()=>b.click(),0)',element)

                def snap(filename):
                    driver.save_screenshot(str(work / 'screen.png'))
                    with Image.open(work / 'screen.png') as im:
                        im.thumbnail((1450, 900))
                        im.convert('RGB').save(dest / filename, optimize=True)

                def vmrow(status):
                    def locate(d):
                        return next((r for r in d.find_elements(By.CSS_SELECTOR, 'tbody tr')
                                     if name in r.text and status in r.text), False)
                    return wait.until(locate)

                driver.get(f'http://127.0.0.1:{server.server_port}/')
                field('[name=username]').send_keys('sme-demo')
                field('[name=password]').send_keys(password)
                xid = window_id(driver.title)
                with rec.scene(xid, 'Đăng nhập portal bằng tài khoản của doanh nghiệp'):
                    click(button('Đăng nhập'))
                    click(button('Máy ảo'))
                    button('Tạo VM')
                with rec.scene(xid, 'Chọn image CirrOS, flavor m1.tiny và mạng private'):
                    click(button('Tạo VM'))
                    field('[name=name]').send_keys(name)
                    Select(field('[name=flavorId]')).select_by_visible_text('m1.tiny · 1.200 ₫/giờ')
                    snap('create.png')
                    click(button('Tạo máy ảo'))
                    wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR,'[role=dialog]')))
                row = vmrow('ACTIVE')
                vm_id = row.find_element(By.TAG_NAME, 'small').text
                assert conn.compute.get_server(vm_id).status == 'ACTIVE'
                print('NOVA ACTIVE', name, vm_id, flush=True)
                with rec.scene(xid, 'Nova cấp VM thật. React hiển thị UUID, IP và trạng thái ACTIVE.'):
                    snap('active.png')
                    click(button(name))
                    field('pre')
                    time.sleep(2)
                    click(button('Đóng'))

                other = app.test_client()
                headers = {'X-Portal-Request': '1'}
                assert other.post('/api/login', json={'username':'other-demo','password':password},
                                  headers=headers).status_code == 200
                assert all(v['id'] != vm_id for v in other.get('/api/vms').json)
                assert other.get('/api/vms/' + vm_id).status_code == 404
                print('PROJECT ISOLATION OK', flush=True)

                shell = work / 'worker.sh'
                shell.write_text(r"""set -eu
show() {
    printf '\n\033[1;32m%s@%s\033[0m:\033[1;34m%s\033[0m$ ' "$(id -un)" "$(hostname)" "${PWD/#$HOME/\~}"
    printf '%s ' "$@"
    printf '\n'
    "$@"
}
sleep 4
show openstack --os-cloud "$1" server show "$2" -c name -c status -c flavor -f yaml
show python -m billing.worker
show python -m billing.worker
touch "$3"
sleep 240
""")
                title = 'StrataCloud - Billing ' + name
                env = {**os.environ,'DATABASE_URL':database,'OPENSTACK_MODE':'real',
                       'PATH':str(Path(sys.executable).parent)+os.pathsep+os.environ['PATH']}
                command = ['/bin/bash', str(shell), args.cloud, vm_id, str(work/'worker.done')]
                with gnome_terminal(title, command, env) as txid:
                    with rec.scene(txid, 'Terminal Ubuntu · Hai lần chạy worker trong cùng một kỳ'):
                        for _ in range(180):
                            if (work/'worker.done').exists():
                                break
                            time.sleep(1)
                        else:
                            raise RuntimeError('Worker terminal chưa hoàn tất.')
                with app.app_context():
                    charges = db().execute('SELECT compute+storage+network FROM ledger WHERE vm_id=?',(vm_id,)).fetchall()
                    assert [r[0] for r in charges] == [1200]
                with rec.scene(xid, 'SQLite lưu một giao dịch 1.200 đồng cho VM m1.tiny'):
                    click(button('Lịch sử phí'))
                    wait.until(lambda d: vm_id in field('tbody').text and '1.200' in field('tbody').text)
                    snap('billing.png')
                    time.sleep(2)
                print('BILLING 1200 VND · ONE ROW', flush=True)
                record_business_views(driver, rec, xid, snap)
                click(button('Máy ảo'))
                with rec.scene(xid, 'Tắt VM từ portal và theo dõi trạng thái Nova'):
                    click(field(f'button[aria-label="Tắt {name}"]'))
                    vmrow('SHUTOFF')
                assert conn.compute.get_server(vm_id).status == 'SHUTOFF'
                auth = conn.config.config['auth']
                horizon = args.horizon.rstrip('/') + '/'
                host = urlsplit(auth['auth_url'])
                if urlsplit(horizon).netloc != host.netloc:
                    raise ValueError('URL Horizon phải cùng host với Keystone của lab.')
                portal_tab = driver.current_window_handle
                driver.switch_to.new_window('tab')
                driver.get(horizon+'project/instances/'+vm_id+'/')
                username = field('#id_username')
                if urlsplit(driver.current_url).netloc != host.netloc:
                    raise ValueError('Horizon đang chuyển hướng sang host khác.')
                username.send_keys(auth['username'])
                field('#id_password').send_keys(auth['password'])
                field('form button[type=submit],form input[type=submit]').click()
                wait.until(lambda d: vm_id in field('body').text and
                           re.search(r'shut\s*off',field('body').text,re.I))
                with rec.scene(xid, 'Horizon xác nhận cùng UUID ở trạng thái Shutoff'):
                    snap('horizon.png')
                    time.sleep(2)
                print('HORIZON SHUTOFF',vm_id,flush=True)
                driver.close()
                driver.switch_to.window(portal_tab)
                with rec.scene(xid, 'Bật lại VM · Portal chờ Nova báo ACTIVE'):
                    click(field(f'button[aria-label="Bật {name}"]'))
                    vmrow('ACTIVE')
                assert conn.compute.get_server(vm_id).status == 'ACTIVE'
                if args.keep_vm:
                    print('NOVA ACTIVE · VM giữ lại', name, vm_id, flush=True)
                else:
                    with rec.scene(xid, 'Xóa VM thử và xác nhận danh sách project đã trống'):
                        click(field(f'button[aria-label="Xóa {name}"]'))
                        wait.until(EC.alert_is_present()).accept()
                    wait.until(lambda _: conn.compute.find_server(vm_id, ignore_missing=True) is None)
                    wait.until(lambda d: 'Project chưa có máy ảo.' in field('body').text)
                    print('NOVA DELETED', vm_id, flush=True)
            rec.finish(dest / 'stratacloud-demo.mp4')
        finally:
            server.shutdown()
            if not args.keep_vm:
                for vm in conn.compute.servers(name=name):
                    if vm.name == name and vm.project_id == conn.current_project_id:
                        conn.compute.delete_server(vm)
                        conn.compute.wait_for_delete(vm,wait=180)


if __name__ == '__main__':
    main()
