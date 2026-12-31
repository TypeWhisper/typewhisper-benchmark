import clsx from "clsx";
import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { deviceDetail, groupDevices, type Device } from "../data/devices";
import { plural } from "../lib/format";

interface Props {
  devices: Device[];
  value: string;
  onChange: (id: string) => void;
}

/** One field for the device the values come from: a list by platform with a search. */
export function DevicePicker({ devices, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(value);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const baseId = useId();
  const optionId = (id: string) => `${baseId}-${id}`;
  const selected = devices.find((device) => device.id === value) ?? devices[0];
  const groups = groupDevices(devices, query);
  const visible = groups.flatMap((group) => group.devices);
  const current = visible.find((device) => device.id === active) ?? visible[0];

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => {
    if (open && current) document.getElementById(`${baseId}-${current.id}`)?.scrollIntoView({ block: "nearest" });
  }, [open, current, baseId]);

  const show = () => {
    setQuery("");
    setActive(selected.id);
    setOpen(true);
  };
  const hide = () => {
    setOpen(false);
    button.current?.focus();
  };
  const choose = (id: string) => {
    hide();
    if (id !== selected.id) onChange(id);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const index = visible.findIndex((device) => device.id === current?.id);
    const targets: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1 };
    if (event.key in targets) {
      event.preventDefault();
      const next = visible[Math.min(visible.length - 1, Math.max(0, targets[event.key]))];
      if (next) setActive(next.id);
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (current) choose(current.id);
    } else if (event.key === "Escape") {
      event.preventDefault();
      hide();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="field relative w-full sm:w-72" ref={root}>
      <span id={`${baseId}-label`}>Measured on</span>
      <button
        ref={button}
        type="button"
        id={`${baseId}-button`}
        className="input flex w-full items-center gap-2 text-left"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${baseId}-label ${baseId}-button`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          event.preventDefault();
          show();
        }}
      >
        <span className="min-w-0 flex-1 truncate">
          {selected.name} <span className="text-muted">· {selected.chip}</span>
        </span>
        <ChevronDown className="size-3.5 flex-none text-muted" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-hairline-strong bg-raised font-sans text-sm tracking-normal text-fg normal-case shadow-[0_12px_32px_rgba(0,0,0,0.16)] sm:w-88">
          <div className="relative border-b border-hairline p-2">
            <Search className="pointer-events-none absolute top-1/2 left-4.5 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="text"
              role="combobox"
              // On a touch screen the keyboard would cover the list.
              autoFocus={!window.matchMedia("(pointer: coarse)").matches}
              className="input w-full pl-8"
              placeholder="Search devices"
              aria-label="Search devices"
              aria-expanded="true"
              aria-controls={`${baseId}-list`}
              aria-activedescendant={current && optionId(current.id)}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
            />
          </div>
          <div id={`${baseId}-list`} role="listbox" aria-label="Devices" className="max-h-96 overflow-y-auto overscroll-contain p-1.5">
            {groups.map((group) => (
              <div key={group.platform} role="group" aria-label={group.name}>
                <div className="meta px-2.5 pt-2.5 pb-1" aria-hidden="true">
                  {group.name}
                </div>
                {group.devices.map((device) => (
                  <div
                    key={device.id}
                    id={optionId(device.id)}
                    role="option"
                    aria-selected={device.id === selected.id}
                    className={clsx("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5", device.id === current?.id && "bg-fg/6")}
                    onPointerMove={() => setActive(device.id)}
                    onClick={() => choose(device.id)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={clsx("block truncate", device.id === selected.id && "font-semibold")}>{device.name}</span>
                      <span className="block truncate text-xs text-muted">{deviceDetail(device)}</span>
                    </span>
                    {device.submissions != null && (
                      <span
                        className="flex-none rounded-full border border-hairline-strong px-2 py-0.5 text-xs text-muted tabular-nums"
                        title={plural(device.submissions, "submission")}
                      >
                        Community · {device.submissions}
                        <span className="visually-hidden"> {device.submissions === 1 ? "submission" : "submissions"}</span>
                      </span>
                    )}
                    <Check className={clsx("size-4 flex-none text-accent", device.id !== selected.id && "invisible")} aria-hidden="true" />
                  </div>
                ))}
              </div>
            ))}
            {visible.length === 0 && <p className="px-2.5 py-3 text-muted">No device matches “{query}”.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
