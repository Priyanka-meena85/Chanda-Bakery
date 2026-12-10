export const orderTransitions = {
  new: ["confirmed", "cancelled"],
  confirmed: ["in_production", "cancelled"],
  in_production: ["quality_check"],
  quality_check: ["ready", "in_production"],
  ready: ["completed"],
  completed: [],
  cancelled: []
};

export function canTransitionOrder(from, to) {
  return Boolean(orderTransitions[from]?.includes(to));
}
