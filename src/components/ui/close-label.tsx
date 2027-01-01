import { useT } from "@/lib/i18n";

export function CloseLabel() {
  const { t } = useT();
  return <span className="sr-only">{t("action.close")}</span>;
}
