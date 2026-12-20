import { useMessages } from "@/i18n/client";
export default function InstallHelp() {
  const t = useMessages();
  return (
    <div className="space-y-4 text-sm">
      <p>{t.installIntro}</p>
      <p>
        <strong>{t.appleDevice}</strong>
        <br />
        {t.installApple}
      </p>
      <p>
        <strong>Android</strong>
        <br />
        {t.installAndroid}
      </p>
      <p>
        <strong>{t.computer}</strong>
        <br />
        {t.installComputer}
      </p>
      <p className="text-fg-muted">{t.installMissing}</p>
    </div>
  );
}
