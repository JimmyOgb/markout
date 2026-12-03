import { NextResponse } from 'next/server';

export const ACTION_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.1.3',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: ACTION_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: '/api/actions/**',
          apiPath: '/api/actions/**',
        },
      ],
    },
    { status: 200, headers: ACTION_HEADERS }
  );
}
