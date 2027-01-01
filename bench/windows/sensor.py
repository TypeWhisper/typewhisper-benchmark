"""Reads what Node cannot: memory and processor time of another process, and whether a game runs.
Keeps the computer awake while it runs, without changing a setting and without the screen.

Requests are lines on standard input, answers JSON lines on standard output:
    watch <pid>   follow this process from now on
    read          its memory in MB now and at its highest, and its processor time in ms
    game          whether a program from a game folder runs; tells no names
"""
import ctypes
import json
import queue
import re
import sys
import threading
from ctypes import wintypes

kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
psapi = ctypes.WinDLL("psapi", use_last_error=True)
kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
kernel32.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(ctypes.c_uint64)] * 4
kernel32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
ES_CONTINUOUS, ES_SYSTEM_REQUIRED = 0x80000000, 0x00000001
GAMES = re.compile(r"\\(steamapps\\common|epic games\\(?!launcher)|riot games|xboxgames|gog games|gog galaxy\\games|eve|ccp)\\", re.I)


class Memory(ctypes.Structure):
    """PROCESS_MEMORY_COUNTERS_EX2"""
    _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + [
        (name, ctypes.c_size_t)
        for name in ("peak_ws", "ws", "a", "b", "c", "d", "commit", "peak_commit", "private", "private_ws")
    ] + [("shared_commit", ctypes.c_uint64)]


psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Memory), wintypes.DWORD]


class Watched:
    def __init__(self, pid):
        self.handle = kernel32.OpenProcess(0x0400 | 0x0010, False, pid)
        self.peak = 0
        if not self.handle:
            raise OSError(f"process {pid} cannot be read")

    def memory(self):
        memory = Memory(cb=ctypes.sizeof(Memory))
        if not psapi.GetProcessMemoryInfo(self.handle, ctypes.byref(memory), memory.cb):
            return None
        self.peak = max(self.peak, memory.private_ws)
        return memory

    def read(self):
        memory = self.memory()
        times = [ctypes.c_uint64() for _ in range(4)]
        kernel32.GetProcessTimes(self.handle, *[ctypes.byref(time) for time in times])
        mb = lambda value: round(value / 2**20, 1)
        return {
            "anonMb": mb(memory.private_ws), "peakAnonMb": mb(self.peak), "rssMb": mb(memory.ws), "peakRssMb": mb(memory.peak_ws),
            "commitMb": mb(memory.commit), "peakCommitMb": mb(memory.peak_commit), "cpuMs": round((times[2].value + times[3].value) / 1e4),
        }

    def close(self):
        kernel32.CloseHandle(self.handle)


def game_runs():
    pids = (wintypes.DWORD * 4096)()
    size = wintypes.DWORD()
    psapi.EnumProcesses(pids, ctypes.sizeof(pids), ctypes.byref(size))
    for pid in pids[: size.value // 4]:
        handle = kernel32.OpenProcess(0x1000, False, pid)
        if not handle:
            continue
        path = ctypes.create_unicode_buffer(1024)
        length = wintypes.DWORD(1024)
        found = kernel32.QueryFullProcessImageNameW(handle, 0, path, ctypes.byref(length))
        kernel32.CloseHandle(handle)
        if found and GAMES.search(path.value):
            return True
    return False


requests = queue.Queue()


def listen():
    for line in sys.stdin:
        requests.put(line.split())
    requests.put(["end"])


kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)
threading.Thread(target=listen, daemon=True).start()
watched = None
while True:
    try:
        request = requests.get(timeout=0.05)
    except queue.Empty:
        if watched:
            watched.memory()
        continue
    if not request:
        continue
    if request[0] == "end":
        break
    try:
        if request[0] == "watch":
            if watched:
                watched.close()
            watched = None
            watched = Watched(int(request[1]))
            answer = watched.read()
        elif request[0] == "read":
            answer = watched.read()
        else:
            answer = {"game": game_runs()}
    except Exception as error:
        answer = {"error": str(error)}
    print(json.dumps(answer), flush=True)
kernel32.SetThreadExecutionState(ES_CONTINUOUS)
