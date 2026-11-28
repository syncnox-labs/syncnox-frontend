"use client";

import { App, ConfigProvider, TimePicker, DatePicker } from "antd";
import theme from "@/config/theme.config";
import { RouteLoader } from "@/components/ui/Loader";
import { emptyArt } from "@/lib/empty/emptyArt";

// Global override: make all TimePicker and DatePicker instances auto-save on time click without requiring OK button
if (typeof window !== "undefined") {
  if (TimePicker) {
    (TimePicker as any).defaultProps = {
      ...(TimePicker as any).defaultProps,
      needConfirm: false,
    };
  }
  if (DatePicker) {
    (DatePicker as any).defaultProps = {
      ...(DatePicker as any).defaultProps,
      needConfirm: false,
    };
  }
}

interface AntdConfigProviderProps {
  children: React.ReactNode;
}

export default function AntdConfigProvider({
  children,
}: AntdConfigProviderProps) {
  return (
    <ConfigProvider
      theme={theme}
      // One loader everywhere: every antd <Spin> draws the Syncnox loop
      spin={{ indicator: <RouteLoader /> }}
      // Empty lists, tables and dropdowns: the same line drawings as the rest of the app
      renderEmpty={(name) => (
        <div className="flex flex-col items-center gap-1.5 py-4 text-center">
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: emptyArt(name === "Select" || name === "Cascader" || name === "TreeSelect" ? "search" : "generic", name === "Select" || name === "Cascader" || name === "TreeSelect" ? 36 : 52) }} />
          <span className="text-[13px] text-[#626E67]">{name === "Select" || name === "Cascader" || name === "TreeSelect" ? "No matches" : "Nothing here yet"}</span>
        </div>
      )}
      form={{
        requiredMark: (label, { required }) => (
          <>
            {label}
            {required && (
              <span style={{ color: "#ff4d4f", marginLeft: 4 }}>*</span>
            )}
          </>
        ),
      }}
    >
      <App>{children}</App>
    </ConfigProvider>
  );
}
