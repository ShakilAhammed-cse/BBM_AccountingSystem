import {currentUser} from '@/lib/auth';
import {memoPhoto} from '@/lib/memos';

/** One memo photo, for the owner and admins only. ?small=1 gives the list picture. */
export async function GET(req: Request, {params}: {params: Promise<{id: string}>}) {
  const user = await currentUser();
  if (!user || user.role === 'staff') return new Response('Unauthorized', {status: 403});
  const data = await memoPhoto((await params).id, new URL(req.url).searchParams.has('small'));
  if (!data) return new Response('Not found', {status: 404});
  return new Response(new Uint8Array(data), {headers: {'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'Content-Disposition': 'inline; filename="memo.jpg"'}});
}
