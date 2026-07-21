import { NextRequest, NextResponse } from 'next/server';
import { getESClient } from '@/lib/elasticsearch';

const MEDIA_INDEX = 'media-transcripts';

const MEDIA_MAPPING = {
  mappings: {
    properties: {
      source_file: { type: 'keyword' },
      title: { type: 'text' },
      media_type: { type: 'keyword' },
      timestamp_start: { type: 'keyword' },
      timestamp_seconds: { type: 'float' },
      chunk_index: { type: 'integer' },
      text: { type: 'semantic_text', inference_id: '.elser-2-elastic' },
      text_bm25: { type: 'text' },
    },
  },
};

interface TranscriptChunk {
  timestamp_start: string;
  timestamp_seconds: number;
  text: string;
  chunk_index: number;
}

function parseTimestampToSeconds(ts: string): number {
  // Handles HH:MM:SS.mmm or HH:MM:SS,mmm or MM:SS.mmm
  const clean = ts.replace(',', '.');
  const parts = clean.split(':').map(parseFloat);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function parseVTT(transcript: string): TranscriptChunk[] {
  const chunks: TranscriptChunk[] = [];
  // Split on cue blocks — blank line separated
  const blocks = transcript.split(/\n\n+/);
  let chunkIndex = 0;

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    // Find the timecode line
    const timeLine = lines.find((l) => l.includes('-->'));
    if (!timeLine) continue;

    const match = timeLine.match(/(\d[\d:.,]+)\s*-->/);
    if (!match) continue;

    const startTs = match[1];
    const seconds = parseTimestampToSeconds(startTs);

    // Text is everything after the timecode line (skip optional cue id before it)
    const timeLineIdx = lines.indexOf(timeLine);
    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '') // strip VTT tags like <c>
      .trim();

    if (!text) continue;

    chunks.push({
      timestamp_start: formatTimestamp(seconds),
      timestamp_seconds: seconds,
      text,
      chunk_index: chunkIndex++,
    });
  }

  return chunks;
}

function parseSRT(transcript: string): TranscriptChunk[] {
  const chunks: TranscriptChunk[] = [];
  const blocks = transcript.split(/\n\n+/);
  let chunkIndex = 0;

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    const timeLine = lines.find((l) => l.includes('-->'));
    if (!timeLine) continue;

    const match = timeLine.match(/(\d[\d:,]+)\s*-->/);
    if (!match) continue;

    const startTs = match[1];
    const seconds = parseTimestampToSeconds(startTs);

    const timeLineIdx = lines.indexOf(timeLine);
    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .trim();

    if (!text) continue;

    chunks.push({
      timestamp_start: formatTimestamp(seconds),
      timestamp_seconds: seconds,
      text,
      chunk_index: chunkIndex++,
    });
  }

  return chunks;
}

function parsePlainText(transcript: string): TranscriptChunk[] {
  const words = transcript.split(/\s+/);
  const chunkSize = 200;
  const chunks: TranscriptChunk[] = [];

  for (let i = 0; i < words.length; i += chunkSize) {
    const slice = words.slice(i, i + chunkSize).join(' ');
    chunks.push({
      timestamp_start: '00:00:00',
      timestamp_seconds: 0,
      text: slice,
      chunk_index: chunks.length,
    });
  }

  return chunks;
}

function detectAndParse(transcript: string): TranscriptChunk[] {
  const trimmed = transcript.trimStart();
  if (trimmed.startsWith('WEBVTT')) {
    return parseVTT(transcript);
  }
  // SRT: has lines like "00:00:00,000 --> 00:00:05,000"
  if (/\d{2}:\d{2}:\d{2},\d{3}\s*-->/.test(transcript)) {
    return parseSRT(transcript);
  }
  return parsePlainText(transcript);
}

async function ensureIndex() {
  const es = getESClient();
  const exists = await es.indices.exists({ index: MEDIA_INDEX });
  if (!exists) {
    await (es.indices.create as Function)({ index: MEDIA_INDEX, body: MEDIA_MAPPING });
  }
}

export async function GET(request: NextRequest) {
  try {
    const es = getESClient();
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action') ?? 'status';

    if (action === 'status') {
      let count = 0;
      let exists = false;
      try {
        exists = await es.indices.exists({ index: MEDIA_INDEX });
        if (exists) {
          const res = await es.count({ index: MEDIA_INDEX });
          count = res.count;
        }
      } catch {
        // index doesn't exist
      }
      return NextResponse.json({ index: MEDIA_INDEX, exists, doc_count: count });
    }

    if (action === 'list') {
      const res = await es.search({
        index: MEDIA_INDEX,
        body: {
          size: 0,
          aggs: {
            files: {
              terms: { field: 'source_file', size: 100 },
              aggs: {
                title: { terms: { field: 'title', size: 1 } },
                media_type: { terms: { field: 'media_type', size: 1 } },
                chunk_count: { value_count: { field: 'chunk_index' } },
              },
            },
          },
        },
      });

      const aggs = res.aggregations as Record<string, { buckets: Array<{
        key: string;
        doc_count: number;
        title: { buckets: Array<{ key: string }> };
        media_type: { buckets: Array<{ key: string }> };
        chunk_count: { value: number };
      }> }>;

      const files = aggs.files.buckets.map((b) => ({
        source_file: b.key,
        doc_count: b.doc_count,
        title: b.title.buckets[0]?.key ?? '',
        media_type: b.media_type.buckets[0]?.key ?? '',
        chunk_count: b.chunk_count.value,
      }));

      return NextResponse.json({ files });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const es = getESClient();
    const body = await request.json();
    const { action } = body as {
      action: 'index' | 'search' | 'delete';
    };

    if (action === 'index') {
      const {
        transcript,
        sourceFile,
        mediaType,
        title,
        description,
      } = body as {
        transcript: string;
        sourceFile: string;
        mediaType: 'audio' | 'video';
        title: string;
        description?: string;
      };

      await ensureIndex();

      const chunks = detectAndParse(transcript);

      const operations = chunks.flatMap((chunk) => [
        { index: { _index: MEDIA_INDEX } },
        {
          source_file: sourceFile,
          title,
          media_type: mediaType,
          description: description ?? '',
          timestamp_start: chunk.timestamp_start,
          timestamp_seconds: chunk.timestamp_seconds,
          chunk_index: chunk.chunk_index,
          text: chunk.text,
          text_bm25: chunk.text,
        },
      ]);

      const result = await es.bulk({ body: operations, refresh: true });

      return NextResponse.json({
        indexed: result.items.length,
        chunks: chunks.length,
      });
    }

    if (action === 'search') {
      const {
        query,
        mode = 'hybrid',
        sourceFile,
      } = body as {
        query: string;
        mode: 'keyword' | 'semantic' | 'hybrid';
        sourceFile?: string;
      };

      const filter = sourceFile
        ? [{ term: { source_file: sourceFile } }]
        : [];

      let queryBody: Record<string, unknown>;

      const keywordClause = {
        multi_match: {
          query,
          fields: ['text_bm25'],
        },
      };

      const semanticClause = {
        semantic: {
          field: 'text',
          query,
        },
      };

      if (mode === 'keyword') {
        queryBody = {
          bool: {
            must: [keywordClause],
            filter,
          },
        };
      } else if (mode === 'semantic') {
        queryBody = {
          bool: {
            must: [semanticClause],
            filter,
          },
        };
      } else {
        // hybrid
        queryBody = {
          bool: {
            should: [keywordClause, semanticClause],
            filter,
            minimum_should_match: 1,
          },
        };
      }

      const res = await es.search({
        index: MEDIA_INDEX,
        body: {
          query: queryBody,
          highlight: {
            fields: { text_bm25: {} },
          },
          size: 20,
        },
      });

      const hits = res.hits.hits.map((hit) => {
        const src = hit._source as Record<string, unknown>;
        return {
          _id: hit._id,
          timestamp_start: src.timestamp_start,
          timestamp_seconds: src.timestamp_seconds,
          text: src.text,
          source_file: src.source_file,
          title: src.title,
          chunk_index: src.chunk_index,
          highlight:
            (hit.highlight?.text_bm25 ?? []).join(' ... '),
          score: hit._score,
        };
      });

      return NextResponse.json({ hits });
    }

    if (action === 'delete') {
      const { sourceFile } = body as { sourceFile: string };

      const result = await es.deleteByQuery({
        index: MEDIA_INDEX,
        body: {
          query: { term: { source_file: sourceFile } },
        },
        refresh: true,
      });

      return NextResponse.json({ deleted: result.deleted });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
