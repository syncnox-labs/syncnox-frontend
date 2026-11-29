import { useState, useEffect } from "react";
import {
  Form,
  Input,
  Select,
  TimePicker,
  Checkbox,
  Switch,
  Button,
  Radio,
} from "antd";
import { FormInstance } from "antd/es/form";
import { CopyOutlined } from "@ant-design/icons";
import { COUNTRY_CODES } from "@/constants/country";
import {
  phoneNumberPattern,
  createTimeWindowStartValidator,
  createTimeWindowEndValidator,
} from "@/utils/form.validation";
import { ROLE_TYPE_OPTIONS } from "./teamForm.constants";
import { useDepotStore } from "@/store/depots.store";
import AddressAutocomplete, {
  AddressData,
} from "@/components/AddressAutocomplete";
import { CustomFieldDefinition, getCustomFields } from "@/apis/custom-fields.api";
import { DynamicCustomFieldsForm } from "@/components/DynamicCustomFieldsForm";
import FormSection from "@/components/Settings/FormSection";
import { AlertTriangle, BriefcaseBusiness, Clock, Gauge, Hash, Mail, MapPinned, Moon, Phone, ShieldCheck, UserRound } from "lucide-react";
import dayjs, { Dayjs } from "dayjs";
import { SteeringWheel } from "@phosphor-icons/react/ssr";

// Roles as choice buttons, each with a symbol people already associate with it
const ROLE_ICONS: Record<string, React.ComponentType<{ size?: number }>> = { admin: ShieldCheck, driver: (props) => <SteeringWheel weight="light" {...props} />, manager: BriefcaseBusiness };
const ROLE_CHOICES = ROLE_TYPE_OPTIONS.map((option) => {
  const Icon = ROLE_ICONS[option.value];
  return { value: option.value, label: <span className="inline-flex items-center gap-1.5">{Icon && <Icon size={15} />}{option.label}</span> };
});


const DAYS = [
  { key: "monday", label: "Monday" },
  { key: "tuesday", label: "Tuesday" },
  { key: "wednesday", label: "Wednesday" },
  { key: "thursday", label: "Thursday" },
  { key: "friday", label: "Friday" },
  { key: "saturday", label: "Saturday" },
  { key: "sunday", label: "Sunday" },
];

type DayShift = { enabled?: boolean; start_time?: Dayjs | null; end_time?: Dayjs | null };
const minutesOf = (time?: Dayjs | null) => (time && dayjs.isDayjs(time) && time.isValid() ? time.hour() * 60 + time.minute() : null);

/** A shift whose end is not after its start runs into the next day; the optimizer already reads it that way. */
function shiftKind(shift: DayShift): "day" | "overnight" | "full" | null {
  const start = minutesOf(shift.start_time);
  const end = minutesOf(shift.end_time);
  if (start == null || end == null) return null;
  if (end === start) return "full";
  return end < start ? "overnight" : "day";
}

interface BasicInformationProps {
  form: FormInstance;
  /** Values set in code (Copy Mon, All day) do not fire onValuesChange; this saves them like an edit. Never creates a new member. */
  onCodeChange?: () => void;
  scheduleBreak: boolean;
  onScheduleBreakChange: (checked: boolean) => void;
  isDriver: boolean;
  startLocationSameAsDepot: boolean;
  onStartLocationSameAsDepotChange: (checked: boolean) => void;
  endLocationSameAsDepot: boolean;
  onEndLocationSameAsDepotChange: (checked: boolean) => void;
  startDepotId?: number;
  setStartDepotId?: (id: number) => void;
  endDepotId?: number;
  setEndDepotId?: (id: number) => void;
}

const BasicInformation = ({
  form,
  onCodeChange,
  scheduleBreak,
  onScheduleBreakChange,
  isDriver,
  startLocationSameAsDepot,
  onStartLocationSameAsDepotChange,
  endLocationSameAsDepot,
  onEndLocationSameAsDepotChange,
  startDepotId,
  setStartDepotId,
  endDepotId,
  setEndDepotId,
}: BasicInformationProps) => {
  const { depots } = useDepotStore();
  const [customFieldDefs, setCustomFieldDefs] = useState<CustomFieldDefinition[]>([]);
  const customFieldValues = form.getFieldValue("custom_fields") || {};
  const startAddress = Form.useWatch("start_address", form);
  const endAddress = Form.useWatch("end_address", form);

  useEffect(() => {
    getCustomFields("team_member")
      .then((defs) => setCustomFieldDefs(defs))
      .catch((err) => console.error("Failed to load team member custom fields", err));
  }, []);

  const depotOptions = depots.map((depot) => ({
    value: depot.id,
    label: depot.name,
  }));

  const copyMondayToAllDays = () => {
    const currentSchedules = form.getFieldValue("day_schedules") || {};
    const mon = currentSchedules.monday;
    if (!mon) return;
    const updated = { ...currentSchedules };
    ["tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].forEach((day) => {
      updated[day] = {
        enabled: mon.enabled,
        start_time: mon.start_time,
        end_time: mon.end_time,
      };
    });
    form.setFieldsValue({ day_schedules: updated });
    // Was form.submit(): on Add Team Member that created the person the moment Copy was pressed
    onCodeChange?.();
  };

  // Where a driver's day starts or ends: one of the depots, or an address of their own
  const endpoint = (which: "start" | "end") => {
    const sameAsDepot = which === "start" ? startLocationSameAsDepot : endLocationSameAsDepot;
    const setSameAsDepot = which === "start" ? onStartLocationSameAsDepotChange : onEndLocationSameAsDepotChange;
    const depotId = which === "start" ? startDepotId : endDepotId;
    const setDepotId = which === "start" ? setStartDepotId : setEndDepotId;
    const address = which === "start" ? startAddress : endAddress;
    return (
      <Form.Item label={which === "start" ? "Start location" : "End location"}>
        <Radio.Group
          aria-label={`${which === "start" ? "Start" : "End"} location type`}
          className="!mb-2"
          value={sameAsDepot ? "depot" : "address"}
          onChange={(event) => setSameAsDepot(event.target.value === "depot")}
          options={[
            { value: "depot", label: "A depot" },
            { value: "address", label: "Another address" },
          ]}
        />
        {sameAsDepot ? (
          <Select
            placeholder="Select depot"
            options={depotOptions}
            value={depotId}
            onChange={(value) => setDepotId?.(value)}
            disabled={!setDepotId}
            getPopupContainer={() => document.body}
          />
        ) : (
          <Form.Item name={`${which}_address`} noStyle>
            <AddressAutocomplete
              value={address}
              placeholder="Type to search address"
              onChange={(value) => {
                form.setFieldsValue({ [`${which}_address`]: value || null, [`${which}_location`]: undefined });
              }}
              onSelect={(addressData: AddressData) => {
                form.setFieldsValue({ [`${which}_address`]: addressData.address_formatted, [`${which}_location`]: addressData.location });
              }}
            />
          </Form.Item>
        )}
      </Form.Item>
    );
  };

  return (
    <>
      <FormSection icon={UserRound} title="Profile" description="Who this person is and what they do in Syncnox.">
        <Form.Item label="Name" name="name" rules={[{ required: true, message: "Name is required" }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Role" name="role_type" rules={[{ required: true, message: "Role type is required" }]}>
          <Radio.Group optionType="button" options={ROLE_CHOICES} />
        </Form.Item>
        <Form.Item label="External identifier" name="external_identifier" extra="The ID this person has in your own systems, if any.">
          <Input style={{ maxWidth: 250 }} prefix={<Hash size={14} className="text-[#626E67]" />} />
        </Form.Item>
      </FormSection>

      <FormSection icon={Phone} title="Contact" description="How dispatch reaches them.">
        <Form.Item label="Email" name="email" rules={[{ type: "email", message: "Please enter a valid email" }]}>
          <Input type="email" prefix={<Mail size={14} className="text-[#626E67]" />} />
        </Form.Item>
        <Form.Item label="Phone number">
          <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-2">
            <Form.Item name={["phone", "countryCode"]} noStyle initialValue={`🇺🇸 +1`}>
              <Select showSearch optionFilterProp="children" className="w-full" getPopupContainer={() => document.body}>
                {COUNTRY_CODES.map((item) => (
                  <Select.Option key={item.code} value={`${item.flag} ${item.code}`}>
                    {item.flag} {item.code} &nbsp; {item.name}
                  </Select.Option>
                ))}
              </Select>
            </Form.Item>
            <Form.Item name={["phone", "number"]} noStyle rules={[phoneNumberPattern]} normalize={(value) => String(value ?? "").replace(/\D/g, "")}>
              <Input type="tel" inputMode="tel" autoComplete="tel-national" aria-label="Phone number" maxLength={15} prefix={<Phone size={14} className="text-[#626E67]" />} />
            </Form.Item>
          </div>
        </Form.Item>
      </FormSection>

      {isDriver && (
        <FormSection icon={MapPinned} title="Start and end of day" description="Where this driver's routes begin and finish.">
          {endpoint("start")}
          {endpoint("end")}
        </FormSection>
      )}

      {/* Hidden location fields for start */}
      <Form.Item name={["start_location", "lat"]} hidden>
        <Input />
      </Form.Item>
      <Form.Item name={["start_location", "lng"]} hidden>
        <Input />
      </Form.Item>

      {/* Hidden location fields for end */}
      <Form.Item name={["end_location", "lat"]} hidden>
        <Input />
      </Form.Item>
      <Form.Item name={["end_location", "lng"]} hidden>
        <Input />
      </Form.Item>

      {/* Driver-specific fields - only show for drivers */}
      {isDriver && (
        <>
          <FormSection icon={Clock} title="Working hours" description="The days and hours this driver can be given work. An end time earlier than the start runs overnight into the next day, for example 22:00 to 06:00.">
            <div className="border border-[#D5DCD8]">
              {DAYS.map((day) => (
                <Form.Item noStyle key={day.key} shouldUpdate>
                  {() => {
                    const schedule: DayShift = form.getFieldValue(["day_schedules", day.key]) || {};
                    const isEnabled = schedule.enabled !== false;
                    const kind = isEnabled ? shiftKind(schedule) : null;
                    const dayIndex = DAYS.findIndex((d) => d.key === day.key);
                    const nextDay = DAYS[(dayIndex + 1) % DAYS.length];
                    const next: DayShift = form.getFieldValue(["day_schedules", nextDay.key]) || {};
                    const endMinutes = minutesOf(schedule.end_time);
                    const nextStart = minutesOf(next.start_time);
                    // An overnight shift still running when the next day's shift begins
                    const overlapsNext = (kind === "overnight" || kind === "full") && next.enabled !== false
                      && endMinutes != null && nextStart != null && nextStart < endMinutes;
                    // Setting a value in code does not count as an edit, so save it the same way "Copy Mon to All Days" does
                    const setAllDay = () => {
                      form.setFieldValue(["day_schedules", day.key], { ...schedule, start_time: dayjs("00:00", "HH:mm"), end_time: dayjs("23:59", "HH:mm") });
                      onCodeChange?.();
                    };

                    return (
                      <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#E3E8E5] px-3 py-1.5 last:border-b-0">
                        <label className="flex w-32 shrink-0 cursor-pointer items-center gap-2.5">
                          <Form.Item
                            name={["day_schedules", day.key, "enabled"]}
                            // A day with no saved value counts as working, so the switch shows on without
                            // overwriting the form's own initial values (which caused a warning per day).
                            getValueProps={(value) => ({ checked: value !== false })}
                            valuePropName="checked"
                            noStyle
                          >
                            <Switch size="small" />
                          </Form.Item>
                          <span className={`text-[13px] ${isEnabled ? "font-medium text-[#12211A]" : "text-[#626E67]"}`}>{day.label}</span>
                        </label>
                        {isEnabled ? (
                          <div className="flex items-center gap-2">
                            <Form.Item name={["day_schedules", day.key, "start_time"]} noStyle>
                              <TimePicker
                                needConfirm={false}
                                size="small"
                                format="HH:mm"
                                placeholder="Start"
                                aria-label={`${day.label} work starts`}
                                style={{ width: 104 }}
                                getPopupContainer={() => document.body}
                              />
                            </Form.Item>
                            <span className="text-xs text-[#626E67]">to</span>
                            <Form.Item name={["day_schedules", day.key, "end_time"]} noStyle>
                              <TimePicker
                                needConfirm={false}
                                size="small"
                                format="HH:mm"
                                placeholder="End"
                                aria-label={`${day.label} work ends`}
                                style={{ width: 104 }}
                                getPopupContainer={() => document.body}
                              />
                            </Form.Item>
                          </div>
                        ) : (
                          <span className="text-xs text-[#626E67]">Not working</span>
                        )}
                        {isEnabled && kind === "overnight" && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0B5D3B]">
                            <Moon size={14} aria-hidden="true" />
                            Overnight, ends {nextDay.label.slice(0, 3)} {schedule.end_time?.format("HH:mm")}
                          </span>
                        )}
                        {isEnabled && kind === "full" && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0B5D3B]">
                            <Moon size={14} aria-hidden="true" />
                            24 hours, ends {nextDay.label.slice(0, 3)} {schedule.end_time?.format("HH:mm")}
                          </span>
                        )}
                        {isEnabled && kind !== "full" && !(minutesOf(schedule.start_time) === 0 && endMinutes === 23 * 60 + 59) && (
                          <button type="button" onClick={setAllDay} title={`Set ${day.label} to 00:00 to 23:59`}
                            className="cursor-pointer border-0 bg-transparent p-0 text-xs text-[#626E67] underline-offset-2 hover:text-[#0B5D3B] hover:underline">
                            All day
                          </button>
                        )}
                        {overlapsNext && (
                          <span role="alert" className="flex w-full items-center gap-1 text-xs text-[#8A5A00]">
                            <AlertTriangle size={14} aria-hidden="true" />
                            Runs into {nextDay.label}, which starts at {next.start_time?.format("HH:mm")}. Move one of them so the shifts don&apos;t overlap.
                          </span>
                        )}
                      </div>
                    );
                  }}
                </Form.Item>
              ))}
            </div>
            <Button type="link" size="small" icon={<CopyOutlined />} onClick={copyMondayToAllDays} style={{ padding: 0, fontSize: 12, marginTop: 8 }}>
              Copy Mon to All Days
            </Button>
          </FormSection>

          <FormSection icon={Gauge} title="Limits and breaks" description="Caps the optimizer respects when it plans this driver's day.">
            <Form.Item label="Distance limit" name="max_distance" extra="The most this driver may travel in a day.">
              <Input type="number" style={{ maxWidth: 180 }} min={0} suffix="km" />
            </Form.Item>
            <Form.Item name="allowed_overtime" valuePropName="checked" className="!mb-2">
              <Checkbox>Allowed Overtime</Checkbox>
            </Form.Item>
            <Form.Item className={scheduleBreak ? "!mb-3" : ""}>
              <Checkbox checked={scheduleBreak} onChange={(e) => onScheduleBreakChange(e.target.checked)}>
                Schedule a break for this driver
              </Checkbox>
            </Form.Item>
            {scheduleBreak && (
              <Form.Item label="Break must happen between">
                <div className="flex items-center gap-2">
                  <Form.Item
                    name="break_time_start"
                    noStyle
                    rules={[createTimeWindowStartValidator(form, "break_time_end", "Break start time", "Break end time")]}
                  >
                    <TimePicker
                      needConfirm={false}
                      format="HH:mm"
                      placeholder="Start"
                      style={{ width: 120 }}
                      getPopupContainer={() => document.body}
                      onChange={() => {
                        form.validateFields(["break_time_end"]);
                      }}
                    />
                  </Form.Item>
                  <span className="text-xs text-[#626E67]">and</span>
                  <Form.Item
                    name="break_time_end"
                    noStyle
                    rules={[createTimeWindowEndValidator(form, "break_time_start", "Break start time", "Break end time")]}
                  >
                    <TimePicker
                      needConfirm={false}
                      format="HH:mm"
                      placeholder="End"
                      style={{ width: 120 }}
                      getPopupContainer={() => document.body}
                      onChange={() => {
                        form.validateFields(["break_time_start"]);
                      }}
                    />
                  </Form.Item>
                </div>
              </Form.Item>
            )}
          </FormSection>
        </>
      )}

      {customFieldDefs.length > 0 && <div className="border-t border-[#D5DCD8] pt-6" />}
      <DynamicCustomFieldsForm
        customFields={customFieldDefs}
        values={customFieldValues}
        onChange={(updated) => form.setFieldsValue({ custom_fields: updated })}
      />
    </>
  );
};

export default BasicInformation;
