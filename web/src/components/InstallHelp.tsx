export default function InstallHelp() {
  return (
    <div className="space-y-4 text-sm">
      <p>
        Open Songfolio from your home screen or desktop. Your lists sync automatically for offline
        reading when you sign in.
      </p>
      <p>
        <strong>iPhone or iPad</strong>
        <br />
        In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown, then tap
        Add.
      </p>
      <p>
        <strong>Android</strong>
        <br />
        In Chrome, open the ⋮ menu, tap Add to Home screen, then Install.
      </p>
      <p>
        <strong>Computer</strong>
        <br />
        In Chrome or Edge, select the install icon in the address bar. In Safari on Mac, choose File
        → Add to Dock.
      </p>
      <p className="text-fg-muted">
        If you don’t see an install option, check whether Songfolio is already installed or try
        another browser.
      </p>
    </div>
  );
}
