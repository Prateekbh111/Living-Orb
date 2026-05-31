export default function JarvisLayout({ children }: { children: React.ReactNode }) {
  // Use small-viewport-height so mobile/desktop browser chrome (and macOS dock
  // visual overlap) is accounted for. svh falls back to vh on older browsers.
  return (
    <div
      className="w-screen overflow-hidden bg-[#020a14]"
      style={{ height: "100svh", minHeight: "100svh" }}
    >
      {children}
    </div>
  );
}
