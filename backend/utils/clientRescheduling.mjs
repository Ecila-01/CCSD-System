export function canClientReschedule(request, now = new Date()) {
  if (!request.requiresSchedule) return false;
  if (request.status === 'Reschedule Requested') return true;
  if (!['Pending', 'In-Progress'].includes(request.status)) return false;
  const appointment = new Date(`${request.appointmentDate}T${request.timeSlot}:00+08:00`);
  return Number.isFinite(appointment.getTime()) && appointment > now;
}
