import {redirect} from 'next/navigation';

/** Editing happens in a popup on the order page; old links keep working. */
export default async function Edit({params}: {params: Promise<{id: string}>}) {
  redirect(`/transactions?edit=${encodeURIComponent((await params).id)}`);
}
