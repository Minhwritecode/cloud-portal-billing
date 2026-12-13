"""Run a project-scoped DevStack demo and assemble a portal/terminal walkthrough."""
import argparse
from contextlib import contextmanager
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import textwrap
from urllib.parse import urlsplit
from uuid import uuid4

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont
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


def _resolve_gnome_terminal_bins():
    server_candidates = [
        '/usr/libexec/gnome-terminal-server',
        '/usr/lib/gnome-terminal/gnome-terminal-server',
    ]
    server_bin = next((p for p in server_candidates if Path(p).is_file()), None)
    if not server_bin:
        raise RuntimeError('Không tìm thấy gnome-terminal-server trên hệ thống Linux.')
    client_bin = shutil.which('gnome-terminal.real') or shutil.which('gnome-terminal')
    if not client_bin:
        raise RuntimeError('Không tìm thấy gnome-terminal trên PATH.')
    return server_bin, client_bin


@contextmanager
def gnome_terminal(title, command, env):
    """Run the requested demo commands in a dedicated GNOME Terminal window."""
    display = env.get('DISPLAY')
    if not display:
        raise RuntimeError('Thiếu biến môi trường DISPLAY (cần phiên desktop X11 hoặc XWayland).')
    server_bin, client_bin = _resolve_gnome_terminal_bins()
    app_id = 'org.gnome.Terminal.Strata' + uuid4().hex[:8]
    server = subprocess.Popen([server_bin, '--app-id', app_id, '--display', display], env=env)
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
        terminal = subprocess.Popen([client_bin, '--app-id=' + app_id, '--display=' + display,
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


def record_business_views(driver, rec, xid, snap, dest):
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
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, 'tbody'))
        if 'Doanh nghiệp mẫu Strata' not in field('tbody').text:
            press('Xuất hóa đơn')
            field('form input')
            fields = driver.find_elements(By.CSS_SELECTOR, 'form input')
            replace(fields[0], 'Doanh nghiệp mẫu Strata')
            replace(fields[1], 'DEMO-001')
            field('form button[type=submit]').click()
            wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR, 'tbody'), 'Doanh nghiệp mẫu Strata'))
        photo('invoices')

    with rec.scene(xid, 'Chi tiết hóa đơn · Xuất CSV đối soát theo UUID VM'):
        press('Chi tiết & In')
        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, '[role="dialog"]')))
        photo('invoice-detail')
        press('Xuất CSV')
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            csv_files = list(dest.glob('SC-*.csv'))
            if csv_files:
                csv_files[0].replace(dest / 'demo-invoice.csv')
                break
            time.sleep(.25)
        else:
            raise RuntimeError('Trình duyệt chưa lưu được file CSV hóa đơn.')
        press('Đóng')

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
    """Group browser actions into named scenes; media frames are assembled after the run."""
    def __init__(self, work):
        self.work = work
        self.work.mkdir(parents=True, exist_ok=True)
        self.scenes = []

    @contextmanager
    def scene(self, xid, caption):
        self.scenes.append(caption)
        yield

    def finish(self, dest):
        dest.with_suffix('.scenes.txt').write_text('\n'.join(self.scenes) + '\n')


FONT_CANDIDATES = {
    False: [
        Path('/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf'),
        Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),
        Path('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'),
        Path('/usr/share/fonts/TTF/DejaVuSans.ttf'),
    ],
    True: [
        Path('/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'),
        Path('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'),
        Path('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'),
        Path('/usr/share/fonts/TTF/DejaVuSans-Bold.ttf'),
    ],
}


def font(size, bold=False):
    for candidate in FONT_CANDIDATES[bool(bold)]:
        if candidate.is_file():
            return ImageFont.truetype(str(candidate), size)
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _ffconcat_quote(path: Path) -> str:
    escaped = str(path).replace("'", r"'\''")
    return f"file '{escaped}'"


def encode_frames(frames, dest, seconds=2.6):
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        lines = []
        for index, frame in enumerate(frames):
            path = directory / f'frame-{index:03d}.png'
            frame.save(path)
            lines.extend([_ffconcat_quote(path), f'duration {seconds}'])
        lines.append(_ffconcat_quote(directory / f'frame-{len(frames)-1:03d}.png'))
        playlist = directory / 'frames.txt'
        playlist.write_text('\n'.join(lines) + '\n')
        subprocess.run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0',
                        '-i', str(playlist), '-fps_mode', 'cfr', '-r', '24', '-c:v', 'libx264',
                        '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                        str(dest)], check=True)


def make_portal_video(dest, vm_id):
    chapters = [
        ('create.png', 'Tạo VM · chọn image CirrOS và flavor m1.tiny'),
        ('active.png', f'Nova cấp VM thật · ACTIVE · UUID {vm_id}'),
        ('catalog.png', 'Danh mục thật từ project OpenStack · image, flavor, network'),
        ('usage.png', 'Quan sát tài nguyên của VM demo'),
        ('pricing.png', 'Bảng giá demo · m1.tiny: 1.200 ₫ mỗi giờ'),
        ('billing.png', 'Lịch sử phí · ledger SQLite theo UUID và kỳ UTC'),
        ('invoices.png', 'Tạo hóa đơn từ các khoản phí chưa lập hóa đơn'),
        ('invoice-detail.png', 'Chi tiết hóa đơn · VAT demo 8% · xuất CSV'),
        ('horizon.png', f'Horizon xác nhận cùng UUID khi SHUTOFF · {vm_id}'),
        ('overview.png', 'Tổng quan cổng dịch vụ StrataCloud'),
    ]
    frames = []
    for image_name, caption in chapters:
        image_path = dest / image_name
        if not image_path.exists():
            continue
        with Image.open(image_path) as source:
            image = source.convert('RGB')
        frame = Image.new('RGB', (1600, 1000), '#08111f')
        draw = ImageDraw.Draw(frame)
        draw.text((48, 22), 'STRATACLOUD  /  DEVSTACK REAL', font=font(22, True), fill='#52d4dc')
        image.thumbnail((1504, 842), Image.Resampling.LANCZOS)
        frame.paste(image, ((1600-image.width)//2, 66 + (842-image.height)//2))
        draw.rounded_rectangle((32, 916, 1568, 980), radius=16, fill='#111c2d', outline='#24354d', width=2)
        draw.text((54, 934), caption, font=font(22, True), fill='#f4f7fb')
        frames.append(frame)
    if len(frames) < 5:
        raise RuntimeError('Chưa đủ ảnh giao diện thật để dựng video demo.')
    encode_frames(frames, dest / 'portal-devstack.mp4', seconds=2.8)


def make_terminal_video(log_path, output_path):
    ansi = re.compile(r'\x1b\[[0-?]*[ -/]*[@-~]')
    text = ansi.sub('', log_path.read_text(errors='replace'))
    lines = [line.rstrip() for line in text.splitlines() if line.strip()]
    groups, group = [], []
    for line in lines:
        if '$ ' in line and group:
            groups.append(group)
            group = []
        group.append(line)
    if group:
        groups.append(group)
    frames = []
    for command in groups:
        frame = Image.new('RGB', (1600, 1000), '#08111f')
        draw = ImageDraw.Draw(frame)
        draw.rounded_rectangle((28, 28, 1572, 972), radius=20, fill='#101722', outline='#2b3b50', width=2)
        draw.rounded_rectangle((29, 29, 1571, 86), radius=18, fill='#1a2636')
        for x, color in [(58, '#ff6b6b'), (84, '#f7c65b'), (110, '#5bc88a')]:
            draw.ellipse((x, 50, x+12, 62), fill=color)
        draw.text((690, 43), 'Ubuntu · billing worker', font=font(19, True), fill='#e8eef5')
        y = 125
        rendered = []
        default_prompt = (
            os.getenv('STRATACLOUD_PROMPT')
            or f'{getpass.getuser()}@{socket.gethostname()}:~/cloud-portal-billing$ '
        )
        for line in command:
            if '$ ' in line:
                _, command_text = line.split('$ ', 1)
                prompt = default_prompt
                wrapped = textwrap.wrap(command_text, width=max(30, 105 - len(prompt)), break_long_words=False,
                                        subsequent_indent='    ') or ['']
                rendered.append((prompt + wrapped[0], True))
                rendered.extend((part, True) for part in wrapped[1:])
            else:
                rendered.extend((part, False) for part in
                                (textwrap.wrap(line, width=112, break_long_words=False) or ['']))
        for line, is_prompt in rendered[-23:]:
            draw.text((62, y), line, font=font(22, is_prompt), fill='#56d6a3' if is_prompt else '#e7edf4')
            y += 31
        draw.rounded_rectangle((48, 884, 1552, 948), radius=12, fill='#132236')
        draw.text((70, 902), 'Captured commands: OpenStack server show · python -m billing.worker × 2',
                  font=font(19, True), fill='#64dce1')
        frames.append(frame)
    if not frames:
        raise RuntimeError('Không có stdout terminal để dựng video lệnh.')
    encode_frames(frames, output_path, seconds=3.0)


def make_demo_videos(dest, vm_id):
    make_portal_video(dest, vm_id)
    log_path = dest / 'ubuntu-terminal.txt'
    if not log_path.is_file():
        raise RuntimeError('Thiếu stdout terminal đã ghi để dựng video lệnh.')
    ansi = re.compile(r'\x1b\[[0-?]*[ -/]*[@-~]')
    plain = ansi.sub('', log_path.read_text(errors='replace'))
    log_path.write_text('\n'.join(line.rstrip() for line in plain.splitlines()) + '\n')
    make_terminal_video(log_path, dest / 'ubuntu-terminal.mp4')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cloud', required=True)
    parser.add_argument('--other-cloud', required=True)
    parser.add_argument('--output', type=Path, required=True, help='Thư mục mới để lưu media.')
    parser.add_argument('--horizon', required=True, help='URL dashboard của lab tin cậy.')
    parser.add_argument('--database', type=Path, default=ROOT / 'cloudportal.db',
                        help='SQLite lưu tài khoản, giao dịch phí và hóa đơn.')
    parser.add_argument('--username', default='sme-demo')
    parser.add_argument('--other-username', default='other-demo')
    parser.add_argument('--resume-vm', help='Tiếp tục demo trên VM đã tạo, không tạo VM mới.')
    parser.add_argument('--keep-vm', action='store_true',
                        help='Giữ VM của lần quay trong project, kể cả khi dừng giữa chừng.')
    args = parser.parse_args()
    dest = args.output.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    if any(dest.iterdir()) and not args.resume_vm:
        raise ValueError('Cần thư mục đầu ra trống.')
    os.environ.update(GDK_BACKEND='x11', MOZ_ENABLE_WAYLAND='0', GDK_SCALE='1')
    with tempfile.TemporaryDirectory() as tmp, get_connection(args.cloud) as conn:
        work = Path(tmp)
        if args.resume_vm:
            server = conn.compute.get_server(args.resume_vm)
            if server.project_id != conn.current_project_id:
                raise ValueError('VM tiếp tục phải thuộc đúng project demo đã chọn.')
            if server.status == 'SHUTOFF':
                conn.compute.start_server(server)
                server = conn.compute.wait_for_server(server, status='ACTIVE', wait=180)
            if server.status != 'ACTIVE':
                raise RuntimeError(f'VM tiếp tục cần ACTIVE, hiện là {server.status}.')
            name = server.name
        else:
            name = 'sme-web-' + uuid4().hex[:6]
        database_path = args.database.resolve()
        database_path.parent.mkdir(parents=True, exist_ok=True)
        database = f'sqlite:///{database_path}'
        app = create_app({'DATABASE_URL': database, 'OPENSTACK_MODE': 'real'})
        if args.resume_vm:
            password = os.environ.get('STRATACLOUD_DEMO_PASSWORD')
            if not password:
                raise RuntimeError('Tiếp tục demo yêu cầu STRATACLOUD_DEMO_PASSWORD trong môi trường.')
            with app.app_context():
                accounts = db().execute('''SELECT a.username, p.cloud FROM accounts a
                                           JOIN projects p USING(scope)''').fetchall()
            users = []
            for requested, cloud in [(args.username, args.cloud), (args.other_username, args.other_cloud)]:
                match = next((row for row in accounts if row['username'] == requested and row['cloud'] == cloud), None)
                if match is None:
                    raise RuntimeError(f'Không tìm thấy tài khoản {requested} đã đăng ký với {cloud}.')
                users.append(requested)
        else:
            password = secrets.token_urlsafe(20)
            with app.app_context():
                names = {row['username'] for row in db().execute('SELECT username FROM accounts')}
            users = []
            for requested, cloud in [(args.username, args.cloud), (args.other_username, args.other_cloud)]:
                username = requested if requested not in names else f'{requested}-{uuid4().hex[:4]}'
                names.add(username)
                result = app.test_cli_runner().invoke(args=['add-user', username, '--cloud', cloud],
                                                      input=f'{password}\n{password}\n')
                if result.exit_code:
                    raise RuntimeError(f'Không đăng ký được named cloud {cloud}.')
                users.append(username)
            with app.app_context():
                assert db().execute('SELECT COUNT(*) FROM projects').fetchone()[0] == 2
            if list(conn.compute.servers()):
                raise RuntimeError('Chọn project demo trống để quay và tính cước riêng cho VM thử.')
        server = make_server('127.0.0.1', 0, app, threaded=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        rec = Recorder(work / 'web')
        terminal_rec = Recorder(work / 'terminal')
        options = webdriver.FirefoxOptions()
        firefox_hint = os.getenv('FIREFOX_BIN') or '/snap/firefox/current/usr/lib/firefox/firefox'
        firefox_bin = firefox_hint if Path(firefox_hint).exists() else shutil.which('firefox')
        if not firefox_bin:
            raise RuntimeError('Không tìm thấy trình duyệt Firefox (cài firefox hoặc đặt FIREFOX_BIN).')
        options.binary_location = firefox_bin
        options.set_preference('signon.rememberSignons', False)
        options.set_preference('layout.css.devPixelsPerPx', '1.0')
        options.set_preference('dom.ipc.processCount', 1)
        options.set_preference('dom.ipc.processCount.webIsolated', 1)
        options.set_preference('browser.tabs.remote.autostart', False)
        options.set_preference('browser.tabs.remote.warmup.enabled', False)
        options.set_preference('layers.acceleration.disabled', True)
        options.set_preference('media.hardware-video-decoding.enabled', False)
        options.set_preference('browser.download.folderList', 2)
        options.set_preference('browser.download.dir', str(dest))
        options.set_preference('browser.download.useDownloadDir', True)
        options.set_preference('browser.helperApps.neverAsk.saveToDisk',
                               'text/csv,text/plain,application/csv,application/octet-stream')
        bundled_driver = Path(firefox_bin).parent / 'geckodriver'
        driver_bin = str(bundled_driver) if bundled_driver.exists() else shutil.which('geckodriver')
        if not driver_bin:
            raise RuntimeError('Không tìm thấy geckodriver trên PATH hoặc cùng thư mục Firefox.')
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
                field('[name=username]').send_keys(users[0])
                field('[name=password]').send_keys(password)
                xid = window_id(driver.title)
                if args.resume_vm:
                    vm_id = args.resume_vm
                    with rec.scene(xid, 'Đăng nhập portal và tiếp tục VM thật đã tạo'):
                        click(button('Đăng nhập'))
                        click(button('Máy ảo'))
                        wait.until(lambda d: any(name in r.text and 'ACTIVE' in r.text
                                                 for r in d.find_elements(By.CSS_SELECTOR, 'tbody tr')))
                        snap('active.png')
                else:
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
                (dest / 'vm.json').write_text(json.dumps({
                    'name': name, 'uuid': vm_id, 'project_id': conn.current_project_id,
                    'cloud': args.cloud, 'status_after_demo': 'ACTIVE',
                }, indent=2) + '\n')
                print('NOVA ACTIVE', name, vm_id, flush=True)
                if not args.resume_vm:
                    print('PORTAL LOGIN', users[0], password, flush=True)
                with rec.scene(xid, 'Nova cấp VM thật. React hiển thị UUID, IP và trạng thái ACTIVE.'):
                    snap('active.png')
                    click(button(name))
                    field('pre')
                    time.sleep(2)
                    click(button('Đóng'))

                other = app.test_client()
                headers = {'X-Portal-Request': '1'}
                assert other.post('/api/login', json={'username':users[1],'password':password},
                                  headers=headers).status_code == 200
                assert all(v['id'] != vm_id for v in other.get('/api/vms').json)
                assert other.get('/api/vms/' + vm_id).status_code == 404
                print('PROJECT ISOLATION OK', flush=True)

                shell = work / 'worker.sh'
                shell.write_text(r"""set -eu
exec > >(tee "$4") 2>&1
show() {
    printf '\n\033[1;32m%s@%s\033[0m:\033[1;34m%s\033[0m$ ' "$(id -un)" "$(hostname)" "${PWD/#$HOME/\~}"
    printf '%s ' "$@"
    printf '\n'
    "$@"
}
sleep 4
show openstack --os-cloud "$1" server show "$2" -c name -c status -c flavor -f yaml
show python -m billing.worker
sleep 3
show python -m billing.worker
touch "$3"
""")
                title = 'StrataCloud - Billing ' + name
                env = {**os.environ,'DATABASE_URL':database,'OPENSTACK_MODE':'real',
                       'PATH':str(Path(sys.executable).parent)+os.pathsep+os.environ['PATH']}
                command = ['/bin/bash', str(shell), args.cloud, vm_id, str(work/'worker.done'),
                           str(dest/'ubuntu-terminal.txt')]
                with gnome_terminal(title, command, env) as txid:
                    with terminal_rec.scene(txid, 'Terminal Ubuntu · Hai lần chạy worker trong cùng một kỳ'):
                        for _ in range(180):
                            if (work/'worker.done').exists():
                                break
                            time.sleep(1)
                        else:
                            raise RuntimeError('Worker terminal chưa hoàn tất.')
                with app.app_context():
                    charges = db().execute('''SELECT period, compute+storage+network AS amount
                                               FROM ledger WHERE scope=? AND vm_id=?''',
                                           ('real:' + conn.current_project_id, vm_id)).fetchall()
                    assert charges and all(row['amount'] == 1200 for row in charges)
                    assert len({row['period'] for row in charges}) == len(charges)
                with rec.scene(xid, 'SQLite lưu một giao dịch 1.200 đồng cho VM m1.tiny'):
                    click(button('Lịch sử phí'))
                    wait.until(lambda d: vm_id in field('tbody').text and '1.200' in field('tbody').text)
                    snap('billing.png')
                    time.sleep(2)
                print('BILLING 1200 VND · ONE ROW', flush=True)
                with rec.scene(xid, 'Danh mục OpenStack · Image, flavor, cấu hình và mạng của project'):
                    click(button('Danh mục OpenStack'))
                    wait.until(lambda d: 'm1.tiny' in field('tbody').text)
                    snap('catalog.png')
                with rec.scene(xid, 'Sử dụng tài nguyên · Thời gian quan sát VM ACTIVE'):
                    click(button('Sử dụng tài nguyên'))
                    wait.until(lambda d: vm_id in field('tbody').text)
                    snap('usage.png')
                with rec.scene(xid, 'Bảng giá · Mức ACTIVE và SHUTOFF theo flavor'):
                    click(button('Bảng giá'))
                    wait.until(lambda d: '1.200' in field('tbody').text)
                    snap('pricing.png')
                record_business_views(driver, rec, xid, snap, dest)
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
            rec.finish(dest / 'portal-devstack.mp4')
            terminal_rec.finish(dest / 'ubuntu-terminal.mp4')
            make_demo_videos(dest, vm_id)
        finally:
            server.shutdown()
            if not args.keep_vm:
                for vm in conn.compute.servers(name=name):
                    if vm.name == name and vm.project_id == conn.current_project_id:
                        conn.compute.delete_server(vm)
                        conn.compute.wait_for_delete(vm,wait=180)


if __name__ == '__main__':
    main()
