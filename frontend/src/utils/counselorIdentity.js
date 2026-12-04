export const counselorKey = request => request.assignedCounselorId || `historical:${request.assignedCounselor || 'Unassigned'}`;
export const assignedTo = (request, user) => Boolean(request.assignedCounselorId && (user?.id || user?._id)) && String(request.assignedCounselorId)===String(user.id || user._id);
export const assignmentValue = request => request.assignedCounselorId || (request.assignedCounselor && request.assignedCounselor!=='Unassigned' ? 'saved-assignment' : '');
