"""Writes the seconds since the last mouse or keyboard input into a file, every two seconds.

Runs in the session of the person at the computer, since Windows tells other sessions nothing about
input (start-idle.ps1). It records nothing but that number. It ends with the stop file, at the
given time, or when the measurement has shown no sign of life for 45 minutes.

    pythonw idle.py <folder> <end as Unix time>
"""
import ctypes
import os
import sys
import time


class LastInput(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint), ("tick", ctypes.c_uint)]


folder, end = sys.argv[1], float(sys.argv[2])
target, stop, alive = (os.path.join(folder, name) for name in ("idle.txt", "stop", "alive"))
started = time.time()
while time.time() < end and not os.path.exists(stop):
    last_life = os.path.getmtime(alive) if os.path.exists(alive) else started
    if time.time() - max(last_life, started) > 45 * 60:
        break
    info = LastInput(ctypes.sizeof(LastInput), 0)
    if ctypes.windll.user32.GetLastInputInfo(ctypes.byref(info)):
        idle = ((ctypes.windll.kernel32.GetTickCount() - info.tick) & 0xFFFFFFFF) // 1000
        try:
            with open(target + ".part", "w") as file:
                file.write(str(idle))
            os.replace(target + ".part", target)
        except OSError:
            pass  # The reader has it open; an old file stops the measurement by itself.
    time.sleep(2)
