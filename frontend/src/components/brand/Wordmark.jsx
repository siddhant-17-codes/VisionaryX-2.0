// The product name is the logo. It looks the same everywhere and never changes on
// hover: "Visionary" in the text colour, the X in the brand orange.
export default function Wordmark({ className = "text-[21px]" }) {
  return (
    <span className={`wordmark ${className}`}>
      Visionary<span className="text-brand">X</span>
    </span>
  );
}
