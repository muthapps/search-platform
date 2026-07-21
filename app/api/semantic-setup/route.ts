import { NextRequest, NextResponse } from 'next/server';
import { getESClient } from '@/lib/elasticsearch';

const SEMANTIC_INDEX = 'web-fideliscare-semantic';
const SOURCE_INDEX = 'web-www-fideliscare-org';

const SEMANTIC_MAPPING = {
  settings: {
    number_of_shards: 1,
    number_of_replicas: 0,
  },
  mappings: {
    properties: {
      title: { type: 'text' },
      url: { type: 'keyword' },
      description: { type: 'text' },
      domain: { type: 'keyword' },
      headings: { type: 'text' },
      language: { type: 'keyword' },
      depth: { type: 'integer' },
      wordCount: { type: 'integer' },
      body_semantic: { type: 'semantic_text', inference_id: '.elser-2-elastic' },
      title_semantic: { type: 'semantic_text', inference_id: '.elser-2-elastic' },
    },
  },
};

async function getStatus() {
  const es = getESClient();

  let semanticCount = 0;
  let sourceCount = 0;

  try {
    const semanticRes = await es.count({ index: SEMANTIC_INDEX });
    semanticCount = semanticRes.count;
  } catch {
    // index may not exist yet
  }

  try {
    const sourceRes = await es.count({ index: SOURCE_INDEX });
    sourceCount = sourceRes.count;
  } catch {
    // source index may not exist
  }

  const progress_pct =
    sourceCount > 0 ? Math.round((semanticCount / sourceCount) * 100) : 0;

  return {
    semantic_count: semanticCount,
    source_count: sourceCount,
    ready: semanticCount > 0,
    progress_pct,
  };
}

export async function GET() {
  try {
    const status = await getStatus();
    return NextResponse.json(status);
  } catch (error) {
    return NextResponse.json(
      { error: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action } = body as { action: 'create' | 'status' | 'reindex' };

    const es = getESClient();

    if (action === 'create') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (es.indices.create as any)({
        index: SEMANTIC_INDEX,
        body: SEMANTIC_MAPPING,
      });
      return NextResponse.json({ created: true });
    }

    if (action === 'reindex') {
      const result = await es.reindex({
        wait_for_completion: false,
        body: {
          source: {
            index: SOURCE_INDEX,
            _source: [
              'title',
              'url',
              'description',
              'domain',
              'headings',
              'language',
              'depth',
              'wordCount',
            ],
          },
          dest: { index: SEMANTIC_INDEX },
          script: {
            source:
              'ctx._source.body_semantic = ctx._source.description; ctx._source.title_semantic = ctx._source.title;',
            lang: 'painless',
          },
        },
      });

      const taskId = result.task;
      return NextResponse.json({
        task: taskId,
        message:
          'Reindex started. ELSER will process documents. Takes 2-5 minutes for 100 docs.',
      });
    }

    if (action === 'status') {
      const status = await getStatus();
      return NextResponse.json(status);
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: String(error) },
      { status: 500 }
    );
  }
}
