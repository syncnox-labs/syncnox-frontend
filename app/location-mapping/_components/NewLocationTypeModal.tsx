"use client";

import { useMemo, useRef, useState } from "react";
import type { InputRef } from "antd";
import { Button, Input, Modal } from "antd";
import { Search } from "lucide-react";
import LocationTypeIcon from "@/components/LocationTypeIcon";
import DialogTitle from "@/components/ui/DialogTitle";
import { LOCATION_ICON_GROUPS, guessIcon } from "@/lib/locationTypes/locationTypeIcons";

/**
 * Create a location type: a name and an icon. The icon is suggested from the name as people type
 * ("Hospital" gives the hospital icon), so most people never need to open the picker.
 * The parent remounts it (key) for each new draft, so the fields start fresh.
 */
export default function NewLocationTypeModal({ open, initialName, existingLabels, onCancel, onCreate, busy }: {
  open: boolean;
  initialName: string;
  existingLabels: string[];
  onCancel: () => void;
  onCreate: (name: string, icon: string) => void;
  busy?: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [icon, setIcon] = useState<string | null>(null); // null = follow the suggestion
  const [query, setQuery] = useState("");
  const nameRef = useRef<InputRef>(null);

  const trimmed = name.trim();
  const shown = icon ?? guessIcon(trimmed);
  const duplicate = existingLabels.some((l) => l.toLowerCase() === trimmed.toLowerCase());
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LOCATION_ICON_GROUPS;
    return LOCATION_ICON_GROUPS.map((g) => ({ ...g, icons: g.icons.filter((i) => i.label.toLowerCase().includes(q) || g.group.toLowerCase().includes(q)) }))
      .filter((g) => g.icons.length);
  }, [query]);

  return (
    <Modal open={open} onCancel={onCancel} width={560} destroyOnHidden afterOpenChange={(o) => o && nameRef.current?.focus()}
      title={<DialogTitle icon={<LocationTypeIcon icon={shown} size={18} />} title="New location type" subtitle="Name the kind of place, and pick the icon it shows on the map." />}
      footer={[
        <Button key="c" onClick={onCancel}>Cancel</Button>,
        <Button key="s" type="primary" disabled={!trimmed || duplicate} loading={busy} onClick={() => onCreate(trimmed, shown)}>Create type</Button>,
      ]}>
      <div className="flex flex-col gap-4 pt-1">
        <label className="flex flex-col gap-1 text-[13px] font-medium text-[#12211A]">
          Name
          <Input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hospital, Hotel, Client office" maxLength={40} />
          {duplicate && <span className="text-xs font-normal text-[#B42318]">A type with this name already exists.</span>}
        </label>

        {/* How it will look, next to how a depot looks, so the difference is obvious */}
        <div className="flex items-center gap-4 border border-[#E3E8E5] bg-[#F6F8F6] px-3 py-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center border border-[#12211A]/50 bg-white text-[#12211A] shadow-sm">
            <LocationTypeIcon icon={shown} size={16} weight="bold" />
          </span>
          <span className="text-[13px] text-[#12211A]"><span className="font-medium">{trimmed || "New type"}</span> on the map
            <span className="block text-xs text-[#626E67]">Depots stay dark squares; stops stay numbered pins.</span>
          </span>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[#12211A]">Icon {icon === null && trimmed && <span className="font-normal text-[#626E67]">· suggested from the name</span>}</span>
            <Input size="small" allowClear prefix={<Search size={13} aria-hidden="true" />} placeholder="Search icons" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: 180 }} />
          </div>
          <div className="max-h-[280px] overflow-y-auto border border-[#E3E8E5] p-2 custom-scrollbar">
            {groups.map((g) => (
              <div key={g.group} className="mb-2 last:mb-0">
                <div className="mb-1 px-1 text-[11px] font-medium uppercase tracking-wide text-[#626E67]">{g.group}</div>
                <div role="radiogroup" aria-label={g.group} className="grid grid-cols-6 gap-1 sm:grid-cols-8">
                  {g.icons.map((i) => {
                    const active = shown === i.key;
                    return (
                      <button key={i.key} type="button" role="radio" aria-checked={active} title={i.label} aria-label={i.label} onClick={() => setIcon(i.key)}
                        className={`flex h-10 cursor-pointer items-center justify-center border ${active ? "border-[#0B5D3B] bg-[#E9F3EE] text-[#0B5D3B]" : "border-transparent bg-white text-[#3A4740] hover:border-[#D5DCD8] hover:bg-[#F6F8F6]"}`}>
                        <LocationTypeIcon icon={i.key} size={20} weight={active ? "bold" : "light"} />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {!groups.length && <p className="m-0 p-3 text-center text-xs text-[#626E67]">No icon matches. Clear the search to see all.</p>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
