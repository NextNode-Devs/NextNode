import type { ApiGetter } from "@/entities/project";
import type { ApiResult } from "@/shared/api/types";

import type { OverviewData } from "../model/overview";

/** Everything the overview shows, in one read (A5 #179). The server decides what the viewer may see. */
export function getDashboard(api: ApiGetter): Promise<ApiResult<OverviewData>> {
  return api.get<OverviewData>("/api/dashboard/");
}
