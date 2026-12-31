import { ApertureLoader } from "@/components/loading/loaders";

export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent">
      <ApertureLoader label="Seriesight" />
    </div>
  );
}
