import type { ComponentPropsWithoutRef, ReactNode } from "react";

export function SettingsPanelHeader({ title, description, children }: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return <header className="options-panel-header">
    <div className="options-panel-header-copy">
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
    {children && <div className="options-panel-header-actions">{children}</div>}
  </header>;
}

type SwitchProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "role" | "onChange"> & {
  onCheckedChange: (checked: boolean) => void;
};

export function SettingsSwitch({ onCheckedChange, className, ...props }: SwitchProps) {
  return <input {...props} type="checkbox" role="switch" className={["options-switch", className].filter(Boolean).join(" ")}
    onChange={event => onCheckedChange(event.currentTarget.checked)} />;
}
