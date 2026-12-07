// Stroke icons on a 24px grid. They take the surrounding text colour unless given one.
const base = {
  viewBox: "0 0 24 24", fill: "none", strokeWidth: 1.8,
  strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: "false",
};

function make(paths, defaultSize = 16, strokeWidth) {
  return function Icon({ size = defaultSize, color = "currentColor", className = "" }) {
    return (
      <svg {...base} width={size} height={size} stroke={color} className={className}
           strokeWidth={strokeWidth || base.strokeWidth}>
        {paths}
      </svg>
    );
  };
}

export const PDFIcon = make(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>);
export const ChatIcon = make(<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />);
export const ImageIcon = make(<><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></>);
export const SparkleIcon = make(<path d="M4 20l6-6M14 4l1.5 3.5L19 9l-3.5 1.5L14 14l-1.5-3.5L9 9l3.5-1.5z" />);
export const HomeIcon = make(<><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></>);
export const PlusIcon = make(<path d="M12 5v14M5 12h14" />, 14, 2);
export const TrashIcon = make(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>, 14);
export const SendIcon = make(<path d="M5 12h14M13 6l6 6-6 6" />, 16, 2);
export const UploadIcon = make(<><path d="M12 16V4M7 9l5-5 5 5" /><path d="M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" /></>, 24);
export const DownloadIcon = make(<><path d="M12 4v12M7 11l5 5 5-5" /><path d="M5 20h14" /></>);
export const CopyIcon = make(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>, 14);
export const ChevronIcon = make(<path d="M6 9l6 6 6-6" />, 14, 2);
export const ArrowLeftIcon = make(<path d="M15 6l-6 6 6 6" />, 16, 2);
export const ArrowRightIcon = make(<path d="M9 6l6 6-6 6" />, 16, 2);
export const CloseIcon = make(<path d="M6 6l12 12M18 6L6 18" />, 16, 2);
export const MenuIcon = make(<path d="M4 7h16M4 12h16M4 17h16" />, 20, 2);
export const ExternalIcon = make(<><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>, 14);
// Signal icons used by Notice.
export const ClockIcon = make(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, 16, 2.2);
export const HourglassIcon = make(<path d="M7 3h10M7 21h10M8 3v3a4 4 0 0 0 8 0V3M8 21v-3a4 4 0 0 1 8 0v3" />, 16, 2.2);
export const AlertIcon = make(<><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></>, 16, 2.2);
export const SearchIcon = make(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>, 16, 2);
export const CheckIcon = make(<path d="M5 12.5l4.5 4.5L19 7.5" />, 16, 2.2);

export function GithubIcon({ size = 16, color = "currentColor", className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true" focusable="false" className={className}>
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.68.8.56A11.5 11.5 0 0 0 12 .5z" />
    </svg>
  );
}
