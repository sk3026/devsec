import React from "react";

const paths = {
  ArrowDownLeft: <><path d="M17 7 7 17" /><path d="M17 17H7V7" /></>,
  ArrowLeft: <><path d="m12 19-7-7 7-7" /><path d="M19 12H5" /></>,
  ArrowRight: <><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></>,
  Bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  Check: <path d="m5 12 4 4L19 6" />,
  CheckCheck: <><path d="m18 6-7 7-3-3" /><path d="m22 10-7.5 7.5L13 16" /><path d="m2 12 4 4 3-3" /></>,
  ChevronDown: <path d="m6 9 6 6 6-6" />,
  CircleHelp: <><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></>,
  Clock3: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  Headphones: <><path d="M3 14v-3a9 9 0 0 1 18 0v3" /><path d="M5 14h2a2 2 0 0 1 2 2v3H7a4 4 0 0 1-4-4v-1a2 2 0 0 1 2-2Z" /><path d="M19 14h-2a2 2 0 0 0-2 2v3h2a4 4 0 0 0 4-4v-1a2 2 0 0 0-2-2Z" /></>,
  LayoutDashboard: <><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="5" rx="1" /><rect x="13" y="10" width="8" height="11" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /></>,
  LogOut: <><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
  MessageCircle: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8Z" /></>,
  Package: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="M3 8v9l9 5 9-5V8" /><path d="M12 13v9" /></>,
  Plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  Search: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>,
  Send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
  ShieldCheck: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11" /><path d="m9 12 2 2 4-4" /></>,
  Sparkles: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z" /><path d="m5 2 .8 1.8L8 5l-2.2 1.2L5 8l-.8-1.8L2 5l2.2-1.2L5 2Z" /></>,
  Ticket: <><path d="M2 9a3 3 0 0 0 0 6v4h20v-4a3 3 0 0 1 0-6V5H2v4Z" /><path d="M13 5v2" /><path d="M13 11v2" /><path d="M13 17v2" /></>,
  X: <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>,
};

function Icon({ name, size = 24, strokeWidth = 1.8, ...props }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

export const ArrowDownLeft = (props) => <Icon name="ArrowDownLeft" {...props} />;
export const ArrowLeft = (props) => <Icon name="ArrowLeft" {...props} />;
export const ArrowRight = (props) => <Icon name="ArrowRight" {...props} />;
export const Bell = (props) => <Icon name="Bell" {...props} />;
export const Check = (props) => <Icon name="Check" {...props} />;
export const CheckCheck = (props) => <Icon name="CheckCheck" {...props} />;
export const ChevronDown = (props) => <Icon name="ChevronDown" {...props} />;
export const CircleHelp = (props) => <Icon name="CircleHelp" {...props} />;
export const Clock3 = (props) => <Icon name="Clock3" {...props} />;
export const Headphones = (props) => <Icon name="Headphones" {...props} />;
export const LayoutDashboard = (props) => <Icon name="LayoutDashboard" {...props} />;
export const LogOut = (props) => <Icon name="LogOut" {...props} />;
export const MessageCircle = (props) => <Icon name="MessageCircle" {...props} />;
export const Package = (props) => <Icon name="Package" {...props} />;
export const Plus = (props) => <Icon name="Plus" {...props} />;
export const Search = (props) => <Icon name="Search" {...props} />;
export const Send = (props) => <Icon name="Send" {...props} />;
export const ShieldCheck = (props) => <Icon name="ShieldCheck" {...props} />;
export const Sparkles = (props) => <Icon name="Sparkles" {...props} />;
export const Ticket = (props) => <Icon name="Ticket" {...props} />;
export const X = (props) => <Icon name="X" {...props} />;
