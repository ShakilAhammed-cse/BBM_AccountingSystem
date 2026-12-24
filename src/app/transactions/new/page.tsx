import {redirect} from 'next/navigation';

/** The entry form now sits on the order page itself; old links keep working. */
export default function NewTransaction() { redirect('/transactions?new=1'); }
