"use client";
import { useEffect, useState, useRef } from "react";
import {
  Form,
  Input,
  Select,
  Button,
  message,
  Flex,
  Radio,
  Menu,
} from "antd";
import { PlusCircleOutlined } from "@ant-design/icons";
import { Vehicle, VehicleType, LoadConstraint } from "@/types/vehicle.type";
import { useVehicleStore } from "@/store/vehicle.store";
import { isTextInput } from "@/utils/form.utils";
import { CustomFieldDefinition, getCustomFields } from "@/apis/custom-fields.api";
import { DynamicCustomFieldsForm } from "@/components/DynamicCustomFieldsForm";
import { AutoSaveSource, useQueuedAutoSave } from "@/hooks/useQueuedAutoSave";
import FormSection from "@/components/Settings/FormSection";
import VehicleLoadEditor from "./VehicleLoadEditor";
import { useTeamStore } from "@/store/team.store";
import { Package, ShieldCheck, Tag, Truck as TruckIcon } from "lucide-react";


interface VehicleFormProps {
  initialData?: Vehicle | null;
  onSubmit?: () => void;
  isInline?: boolean;
  showSubmitButton?: boolean;
}

const VEHICLE_TYPES: { value: VehicleType; label: string }[] = [
  { value: "car", label: "Car" },
  { value: "van", label: "Van" },
  { value: "vehicle", label: "Vehicle"},
  { value: "bus", label: "Bus" },
  { value: "small_truck", label: "Small Truck" },
  { value: "truck", label: "Truck" },
  { value: "scooter", label: "Scooter" },
  { value: "foot", label: "Foot" },
  { value: "bike", label: "Bike" },
  { value: "mountain_bike", label: "Mountain Bike" },
];

// One question per tab: what it is, what it carries, who drives it, how far it can go.
type SectionKey = "basic" | "capacity" | "driver" | "limits";

const VehicleForm = ({
  initialData = null,
  onSubmit,
  isInline = false,
  showSubmitButton = false,
}: VehicleFormProps) => {
  const [messageApi, contextHolder] = message.useMessage();
  // Keep pending saves isolated from the next selected record.
  const [form] = Form.useForm();
  const { createVehicleAction, updateVehicleAction, isLoading, vehicles } =
    useVehicleStore();

  const [activeSection, setActiveSection] = useState<SectionKey>("basic");
  const watchedType = Form.useWatch("type", form) as VehicleType | undefined;
  const watchedName = Form.useWatch("name", form) as string | undefined;
  const watchedSkills = (Form.useWatch("required_skills", form) as string[] | undefined) ?? [];
  const watchedRelation = (Form.useWatch("relation", form) as "and" | "or" | undefined) ?? "and";
  const { teams } = useTeamStore();
  // Skills drivers already have, offered as choices so names match exactly
  const knownSkills = Array.from(new Set((teams ?? []).flatMap((t) => t.skills ?? []).map((x) => String(x).trim()).filter(Boolean))).sort();
  const drivers = (teams ?? []).filter((t) => String(t.role_type ?? "driver") === "driver" && String(t.status ?? "active") === "active");
  const need = watchedSkills.map((x) => String(x).toLowerCase().trim()).filter(Boolean);
  const qualified = need.length === 0 ? drivers : drivers.filter((d) => {
    const has = new Set((d.skills ?? []).map((x) => String(x).toLowerCase().trim()));
    return watchedRelation === "or" ? need.some((n) => has.has(n)) : need.every((n) => has.has(n));
  });
  const [customFieldDefs, setCustomFieldDefs] = useState<CustomFieldDefinition[]>([]);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, any>>({});
  const customFieldValuesRef = useRef<Record<string, any>>({});

  useEffect(() => {
    getCustomFields("vehicle")
      .then((defs) => setCustomFieldDefs(defs))
      .catch((err) => console.error("Failed to load vehicle custom fields", err));
  }, []);

  useEffect(() => {
    if (initialData?.custom_fields) {
      customFieldValuesRef.current = initialData.custom_fields;
      setCustomFieldValues(initialData.custom_fields);
    }
  }, [initialData]);

  // Auto-save ref
  const isPrefillingRef = useRef<boolean>(true);
  const prevInitialDataIdRef = useRef<number | null>(null);

  const triggerAutoSave = () => {
    if (!initialData?.id || isPrefillingRef.current) return;
    scheduleAutoSave();
  };

  const handleValuesChange = () => {
    triggerAutoSave();
  };

  const handleBlurCapture = (e: React.FocusEvent) => {
    if (isTextInput(e.target as Element)) {
      triggerAutoSave();
    }
  };

  const defaultValues = {
    name: `Vehicle ${
      vehicles.length > 0 ? vehicles.length + 1 : 1
    }`,
    type: "car" as VehicleType,
    load_constraints: [],
    required_skills: [],
    relation: "and",
  };

  // prefill form
  useEffect(() => {
    if (initialData?.id && initialData.id === prevInitialDataIdRef.current) {
      return;
    }

    if (initialData) {
      prevInitialDataIdRef.current = initialData.id;
      isPrefillingRef.current = true;
      form.setFieldsValue({
        name: initialData.name,
        license_plate: initialData.license_plate,
        make: initialData.make,
        model: initialData.model,
        type: initialData.type,
        load_constraints: initialData.load_constraints ?? [],
        required_skills: initialData.required_skills ?? [],
        relation: initialData.relation ?? "and",
      });
      setTimeout(() => {
        isPrefillingRef.current = false;
      }, 200);
    } else {
      form.resetFields();
    }
  }, [initialData, form]);

  const persistVehicle = async (source: AutoSaveSource) => {
    const values = await form.validateFields();
    try {
      const payload = {
        ...values,
        required_skills: values.required_skills ?? [],
        relation: values.relation ?? "and",
        load_constraints: (values.load_constraints ?? []).map(
          (c: LoadConstraint) => ({
            constraint_type: c.constraint_type,
            max_value: c.max_value,
            unit: c.unit,
            label: c.label ?? null,
          })
        ),
        custom_fields: customFieldValuesRef.current,
      };

      if (initialData?.id) {
        await updateVehicleAction({
          ...initialData,
          ...payload,
        });
        if (source === "manual") {
          messageApi.success("Vehicle saved successfully");
        }
      } else {
        await createVehicleAction(payload);
        messageApi.success("Vehicle created successfully");
        form.resetFields();
        customFieldValuesRef.current = {};
        setCustomFieldValues({});
      }
      if (source === "manual") onSubmit?.();
    } catch (e: any) {
      console.error(e?.detail || e);
      let errorMessage = "Something went wrong";
      if (Array.isArray(e?.detail)) {
        errorMessage = e.detail.map((err: any) => {
          if (err.msg?.includes("not a valid email address")) {
            return "Email address is not valid";
          }
          return err.msg;
        }).join(", ");
      } else if (typeof e?.detail === "string") {
        errorMessage = e.detail;
      }
      messageApi.error(errorMessage);
      throw e;
    }
  };

  const { scheduleAutoSave, saveNow } = useQueuedAutoSave({
    enabled: Boolean(initialData?.id),
    save: persistVehicle,
  });

  const onFinish = async () => {
    try {
      if (initialData?.id) {
        await saveNow();
      } else {
        await persistVehicle("manual");
      }
    } catch {
      // The persistence function already displays the actionable error.
    }
  };

  const menuItems = [
    { key: "basic", label: "Basic information" },
    { key: "capacity", label: "Capacity" },
    { key: "driver", label: "Driver" },
    { key: "limits", label: "Limits" },
  ];

  return (
    <Flex vertical className="responsive-entity-form" style={{ height: isInline ? "auto" : "100%", overflow: isInline ? "visible" : "hidden" }}>
      {contextHolder}

      {/* Left Sidebar Menu */}
      <label className="entity-section-select">
        Section
        <select aria-label="Form section" value={activeSection} onChange={event => setActiveSection(event.target.value as SectionKey)}>
          {menuItems.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>
      <div
        className="entity-form-nav"
        style={{ boxShadow: "inset 0 -2px 0 #DCDFE4", marginBottom: 16, flexShrink: 0 }}
      >
        <Menu
          mode="horizontal"
          disabledOverflow
          selectedKeys={[activeSection]}
          onClick={({ key }) => setActiveSection(key as SectionKey)}
          items={menuItems}
          style={{ border: "none", fontSize: "14px", background: "transparent", lineHeight: "34px" }}
        />
      </div>

      {/* Right Content Area */}
      <Flex
        vertical
        className="entity-form-content"
        style={{
          flex: 1,
          overflow: isInline ? "visible" : "hidden",
          paddingLeft: 0,
          minHeight: 0,
        }}
      >
        {/* Scrollable Form Area */}
        <Flex
          vertical
          style={{
            flex: 1,
            overflowY: isInline ? "visible" : "auto",
            overflowX: "hidden",
            paddingRight: "8px",
          }}
          className="custom-scrollbar"
        >
          <Form
            id={initialData?.id ? `vehicle-${initialData.id}` : undefined}
            form={form}
            layout="vertical"
            onFinish={onFinish}
            onValuesChange={handleValuesChange}
            onBlurCapture={handleBlurCapture}
            initialValues={initialData ? undefined : defaultValues}
            autoComplete="off"
          >
            {/* Section 1: Basic Information */}
            <div style={{ display: activeSection === "basic" ? "block" : "none" }}>
              {/* Row 1: Name, License Plate */}
              <FormSection icon={Tag} title="Identity" description="How this vehicle is named in plans and on the road.">
                <Form.Item label="Name" name="name" rules={[{ required: true, message: "Please enter vehicle name" }]}>
                  <Input />
                </Form.Item>
                <Form.Item label="License plate" name="license_plate">
                  <Input style={{ maxWidth: 250 }} />
                </Form.Item>
              </FormSection>

              <FormSection icon={TruckIcon} title="Vehicle" description="What kind of vehicle it is.">
                <Form.Item label="Type" name="type">
                  <Select
                    showSearch
                    placeholder="Select vehicle type"
                    options={VEHICLE_TYPES}
                    allowClear
                    style={{ maxWidth: 250 }}
                    getPopupContainer={() => document.body}
                  />
                </Form.Item>
                <div className="grid grid-cols-2 gap-3">
                  <Form.Item label="Make" name="make">
                    <Input />
                  </Form.Item>
                  <Form.Item label="Model" name="model">
                    <Input />
                  </Form.Item>
                </div>
              </FormSection>
              <DynamicCustomFieldsForm
                customFields={customFieldDefs}
                values={customFieldValues}
                onChange={(updated) => {
                  customFieldValuesRef.current = updated;
                  setCustomFieldValues(updated);
                  triggerAutoSave();
                }}
              />
            </div>

            {/* Driver: who may drive it */}
            <div style={{ display: activeSection === "driver" ? "block" : "none" }}>
              {/* Required skills and how they are matched */}
              <FormSection icon={ShieldCheck} title="Who can drive it" description="Optional. The licence or training a driver needs for this vehicle.">
                <Form.Item label="Driver needs" name="required_skills" extra="Pick a skill your drivers have, or type a new one and press Enter. For example: Class 4 licence, Wheelchair lift.">
                  <Select
                    mode="tags"
                    style={{ width: "100%" }}
                    placeholder="No special skill needed"
                    aria-label="Required skills"
                    options={knownSkills.map((k) => ({ value: k, label: k }))}
                    tokenSeparators={[","]}
                    getPopupContainer={() => document.body}
                  />
                </Form.Item>
                {watchedSkills.length > 1 && (
                  <Form.Item label="A driver needs" name="relation">
                    <Radio.Group buttonStyle="solid">
                      <Radio.Button value="and">All of these skills</Radio.Button>
                      <Radio.Button value="or">Any one of them</Radio.Button>
                    </Radio.Group>
                  </Form.Item>
                )}
                {need.length > 0 && (
                  <div className="-mt-1 mb-2 text-[13px]" style={{ color: qualified.length ? "#4A5750" : "#B42318" }}>
                    {qualified.length === 0
                      ? "No driver has this yet, so nobody qualifies for this vehicle. Add the skill to a driver in Team."
                      : <>{qualified.length} of {drivers.length} drivers qualify: <span style={{ color: "#12211A" }}>{qualified.slice(0, 4).map((d) => d.name).join(", ")}{qualified.length > 4 ? ` and ${qualified.length - 4} more` : ""}</span>.</>}
                    <div className="mt-0.5 text-xs" style={{ color: "#7A5200" }}>Planning warns about an unqualified driver but does not stop it yet.</div>
                  </div>
                )}
              </FormSection>

            </div>

            {/* Capacity and Limits share the one load_constraints list, so one field serves both tabs */}
            <div style={{ display: activeSection === "capacity" || activeSection === "limits" ? "block" : "none" }}>
              <FormSection icon={Package}
                title={activeSection === "limits" ? "Limits" : "Capacity"}
                description={activeSection === "limits" ? "How far or how long this vehicle can work in a day. Leave empty for no limit." : "The most this vehicle can take at once."}>
                <Form.Item name="load_constraints" noStyle>
                  <VehicleLoadEditor part={activeSection === "limits" ? "limits" : "capacity"} vehicleType={watchedType} vehicleName={watchedName} />
                </Form.Item>
              </FormSection>
            </div>
          </Form>
        </Flex>

        {/* Fixed Button at Bottom */}
        {(!isInline || showSubmitButton) && (
          <Flex style={{ paddingTop: 16 }}>
            <Button
              loading={isLoading}
              type="primary"
              htmlType="submit"
              block
              icon={<PlusCircleOutlined />}
              onClick={() => form.submit()}
            >
              {initialData ? "Save" : "Add Vehicle"}
            </Button>
          </Flex>
        )}
      </Flex>
    </Flex>
  );
};

export default VehicleForm;
