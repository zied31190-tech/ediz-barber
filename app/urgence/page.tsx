import BookingFlow from '@/components/BookingFlow';
import { urgentService } from '@/lib/urgent-booking';

export const dynamic = 'force-dynamic';

export default async function UrgencePage() {
  return <BookingFlow service={await urgentService()} urgent />;
}
