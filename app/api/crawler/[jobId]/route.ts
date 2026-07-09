import { NextRequest, NextResponse } from "next/server";
import { getJob, stopJob } from "@/lib/crawler";

export async function GET(
  _req: NextRequest,
  { params }: { params: { jobId: string } }
) {
  const job = getJob(params.jobId);
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  return NextResponse.json(job);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { jobId: string } }
) {
  const stopped = stopJob(params.jobId);
  if (!stopped) return NextResponse.json({ error: "Job not found or not running" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
