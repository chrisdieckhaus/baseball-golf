import { bonusHandlers } from "@/lib/number-bonus-api";

// Hit the Number's first bonus round, "Max it out": the biggest total you can get.
export const { GET, POST } = bonusHandlers("max");
