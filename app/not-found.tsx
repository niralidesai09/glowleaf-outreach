import Link from "next/link";
import { Icon } from "./ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <Icon name="leaf" className="mx-auto h-10 w-10 text-leaf-400" />
      <h1 className="mt-6 font-display text-4xl tracking-tight">This page blew away.</h1>
      <p className="mt-3 text-sm text-muted">The campaign or page you were looking for doesn&apos;t exist, or the link is incomplete.</p>
      <Link href="/" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-leaf-700">
        <Icon name="back" className="h-4 w-4" /> Back to campaigns
      </Link>
    </div>
  );
}
