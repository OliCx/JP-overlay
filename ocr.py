import base64, ctypes, ctypes.wintypes, json, sys, threading, time
import cv2, numpy as np, mss
from meikiocr import MeikiOCR

ctypes.windll.shcore.SetProcessDpiAwareness(2)
user32 = ctypes.windll.user32
KEYS = {"shift": 0x10, "ctrl": 0x11, "alt": 0x12, "mouse3": 0x04,
        "mouse4": 0x05, "mouse5": 0x06, "f8": 0x77}
cfg, held = {}, False

def send(**msg):
    print(json.dumps(msg), flush=True)

def read_config():
    for line in sys.stdin:
        cfg.update(json.loads(line))
        cfg["dirty"] = True

def screenshot(screen):
    """JPEG of the window you are tabbed into (the overlay is excluded from capture)."""
    try:
        hwnd = user32.GetForegroundWindow()
        rect, origin = ctypes.wintypes.RECT(), ctypes.wintypes.POINT()
        user32.GetClientRect(hwnd, ctypes.byref(rect))
        user32.ClientToScreen(hwnd, ctypes.byref(origin))
        shot = screen.grab({"left": origin.x, "top": origin.y, "width": rect.right, "height": rect.bottom})
        img = np.ascontiguousarray(np.array(shot)[:, :, :3])
        k = min(1, 1280 / img.shape[1])
        img = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        return base64.b64encode(cv2.imencode(".jpg", img)[1]).decode()
    except Exception as e:
        print("screenshot failed:", e, file=sys.stderr)

def watch_key():
    global held
    screen = mss.mss()
    while True:
        down = bool(user32.GetAsyncKeyState(KEYS.get(cfg.get("hold_key"), 0x10)) & 0x8000)
        if down != held:
            held = down
            shot = screenshot(screen) if down and cfg.get("screenshot", True) else None
            send(type="key", down=down, shot=shot)
        time.sleep(0.015)

def edges(img):
    g = cv2.cvtColor(cv2.resize(img, None, fx=0.5, fy=0.5), cv2.COLOR_BGR2GRAY)
    return cv2.morphologyEx(g, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 60

def diff(a, b):
    if a is None or b is None or a.shape != b.shape:
        return 1.0
    return np.logical_xor(a, b).sum() / max(np.logical_or(a, b).sum(), 1)

def main():
    ocr = MeikiOCR()
    threading.Thread(target=read_config, daemon=True).start()
    threading.Thread(target=watch_key, daemon=True).start()
    prev = done = None
    pending = None
    with mss.mss() as screen:
        while True:
            time.sleep(max(cfg.get("interval_ms", 500), 100) / 1000)
            r = cfg.get("region")
            if not r or held or cfg.get("paused"):
                continue
            shot = screen.grab({k: int(r[k]) for k in ("left", "top", "width", "height")})
            img = np.ascontiguousarray(np.array(shot)[:, :, :3])
            now, limit = edges(img), cfg.get("change_threshold", 0.03)
            moving, prev = diff(now, prev) > limit, now
            if cfg.pop("dirty", False):
                done = None
            if cfg.get("rescan_only_on_change", True):
                if diff(now, done) <= limit:
                    pending = None
                    continue
                pending = pending or time.time()
                # wait for typewriter text to finish, but never more than 3s
                if moving and time.time() - pending < cfg.get("max_wait_s", 3):
                    continue
            s = cfg.get("upscale", 1)
            big = img if s == 1 else cv2.resize(img, None, fx=s, fy=s,
                interpolation=cv2.INTER_CUBIC if cfg.get("smooth", True) else cv2.INTER_NEAREST)
            lines = []
            for line in ocr.run_ocr(big):
                chars = [{"c": c["char"], "box": [float(v) / s for v in c["bbox"]]} for c in line["chars"]]
                if chars:
                    lines.append(chars)
            done, pending = now, None
            send(type="text", lines=lines)

main()
