package com.project.service;

import com.project.common.DateRange;
import com.project.common.Statuses;
import com.project.auth.UserContext;
import com.project.mapper.ClaimMapper;
import com.project.mapper.ItemMapper;
import com.project.pojo.OpLog;
import com.project.vo.FoundTrendVO;
import com.project.vo.StatisticsVO;
import org.springframework.stereotype.Service;

import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

@Service
public class AdminService {

    private final ItemMapper itemMapper;
    private final ClaimMapper claimMapper;
    private final LogService logService;

    public AdminService(ItemMapper itemMapper, ClaimMapper claimMapper, LogService logService) {
        this.itemMapper = itemMapper;
        this.claimMapper = claimMapper;
        this.logService = logService;
    }

    @Transactional(readOnly = true)
    public StatisticsVO statistics(DateRange dates) {
        UserContext.requireAdmin();
        StatisticsVO vo = new StatisticsVO();
        vo.setPublicFoundCount(itemMapper.countByStatusAndType(Statuses.ITEM_PUBLIC, Statuses.TYPE_FOUND));
        vo.setClaimedFoundCount(itemMapper.countByStatusAndType(Statuses.ITEM_CLAIMED, Statuses.TYPE_FOUND));
        vo.setPendingClaimCount(claimMapper.countByStatus(Statuses.CLAIM_PENDING));
        vo.setCategoryCounts(itemMapper.countPublicByCategory());
        vo.setLocationCounts(itemMapper.countPublicByLocation());
        List<FoundTrendVO> trend = itemMapper.selectFoundTrend(dates);
        long eligible = trend.stream().mapToLong(FoundTrendVO::getPublishedCount).sum();
        long completed = trend.stream().mapToLong(FoundTrendVO::getCompletedCount).sum();
        vo.setTrend(trend);
        vo.setEligibleFoundCount(eligible);
        vo.setCompletedFoundCount(completed);
        if (eligible > 0) {
            vo.setCompletionRate(BigDecimal.valueOf(completed).movePointRight(2)
                    .divide(BigDecimal.valueOf(eligible), 2, RoundingMode.HALF_UP));
        }
        return vo;
    }

    public List<OpLog> recentLogs(int limit) {
        UserContext.requireAdmin();
        return logService.recent(Math.min(Math.max(limit, 1), 200));
    }
}
