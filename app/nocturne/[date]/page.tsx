import { notFound } from 'next/navigation';
import NightFlow from '@/components/NightFlow';
import { nightOpenings, nightServices } from '@/lib/night-booking';

export const dynamic = 'force-dynamic';

export default async function NocturnePage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const night = (await nightOpenings()).find((n) => n.date === date);
  if (!night) notFound();
  return <NightFlow night={night} services={await nightServices()} />;
}
