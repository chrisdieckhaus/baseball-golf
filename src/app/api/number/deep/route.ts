import { bonusHandlers } from "@/lib/number-bonus-api";

// Hit the Number's second bonus round, "Deep Cuts": the smallest total you can
// get, with at least 1 of the stat from every pick.
export const { GET, POST } = bonusHandlers("deep");
