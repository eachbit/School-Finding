package com.project.vo;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import java.math.BigDecimal;
import java.util.List;

@Data
@Schema(description = "管理端统计")
public class StatisticsVO {

    @Schema(description = "公开拾物总数（type=FOUND 且 status=PUBLIC）")
    private long publicFoundCount;

    @Schema(description = "已领取拾物数（type=FOUND 且 status=CLAIMED）")
    private long claimedFoundCount;

    @Schema(description = "待审核认领申请数（claim.status=PENDING）")
    private long pendingClaimCount;

    @Schema(description = "公开信息按类别统计，数量前十")
    private List<CountVO> categoryCounts;

    @Schema(description = "公开信息按地点统计，数量前十")
    private List<CountVO> locationCounts;

    @Schema(description = "日期范围内曾审核公开的拾物数")
    private long eligibleFoundCount;

    @Schema(description = "纳入统计且截至查询时已交接的拾物数")
    private long completedFoundCount;

    @JsonInclude(JsonInclude.Include.ALWAYS)
    @Schema(description = "已交接拾物占比，0 至 100，无可统计拾物时为 null")
    private BigDecimal completionRate;

    @Schema(description = "按首次提交日期归组的发布和交接数")
    private List<FoundTrendVO> trend;
}
