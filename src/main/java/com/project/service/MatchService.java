package com.project.service;

import com.project.auth.LoginUser;
import com.project.auth.UserContext;
import com.project.common.BizException;
import com.project.common.Statuses;
import com.project.mapper.ItemMapper;
import com.project.pojo.Item;
import com.project.vo.MatchVO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class MatchService {

    private static final int MAX_RESULT = 5;
    private static final int CANDIDATE_LIMIT = 200;

    private static final Set<String> UNKNOWN_COLORS = Set.of("未知", "不详", "不确定", "未填写", "unknown", "n/a", "?", "？", "-");

    private static final Pattern CJK = Pattern.compile("[\\u4e00-\\u9fa5]+");
    private static final Pattern WORD = Pattern.compile("[a-z0-9]+");

    private final ItemMapper itemMapper;
    private final int minScore;

    public MatchService(ItemMapper itemMapper, @Value("${app.match.min-score:60}") int minScore) {
        if (minScore < 0 || minScore > 100) {
            throw new IllegalArgumentException("app.match.min-score 必须在 0 至 100 之间");
        }
        this.itemMapper = itemMapper;
        this.minScore = minScore;
    }

    public int getMinScore() {
        return minScore;
    }

    @Transactional(readOnly = true)
    public List<MatchVO> matches(Long itemId) {
        LoginUser me = UserContext.require();
        Item source = itemMapper.selectById(itemId);
        if (source == null) {
            throw BizException.of404("信息不存在");
        }
        boolean owner = me.getId().equals(source.getPublisherId());
        if (!Statuses.ITEM_PUBLIC.equals(source.getStatus()) && !owner && !Statuses.isAdmin(me.getRole())) {
            throw BizException.of404("信息不存在或未公开");
        }

        String oppositeType = Statuses.isLost(source.getType()) ? Statuses.TYPE_FOUND : Statuses.TYPE_LOST;
        List<MatchVO> result = new ArrayList<>();
        int offset = 0;
        List<Item> candidates;
        do {
            candidates = itemMapper.selectMatchCandidates(oppositeType, offset, CANDIDATE_LIMIT);
            for (Item candidate : candidates) {
                ScoreResult sr = score(source, candidate);
                if (sr.score >= minScore) {
                    result.add(toVO(candidate, sr));
                }
            }
            result.sort(Comparator.comparingInt(MatchVO::getScore).reversed()
                    .thenComparing(MatchVO::getItemId));
            if (result.size() > MAX_RESULT) {
                result.subList(MAX_RESULT, result.size()).clear();
            }
            offset += candidates.size();
        } while (candidates.size() == CANDIDATE_LIMIT);
        return result;
    }

    private MatchVO toVO(Item item, ScoreResult sr) {
        MatchVO vo = new MatchVO();
        vo.setItemId(item.getId());
        vo.setTitle(item.getTitle());
        vo.setType(item.getType());
        vo.setCategory(item.getCategory());
        vo.setLocation(item.getLocation());
        vo.setHappenTime(item.getHappenTime());
        vo.setColor(item.getColor());
        vo.setImageUrl(item.getImageUrl());
        vo.setScore(sr.score);
        vo.setReasons(sr.reasons);
        return vo;
    }

    public static ScoreResult score(Item a, Item b) {
        int total = 0;
        List<String> reasons = new ArrayList<>();

        if (same(a.getCategory(), b.getCategory())) {
            total += 35;
            reasons.add("类别相同（" + a.getCategory() + "）+35");
        } else {
            reasons.add("类别不同（" + nvl(a.getCategory()) + " / " + nvl(b.getCategory()) + "）+0");
        }

        double similarity = titleSimilarity(a.getTitle(), b.getTitle());
        int titleScore = (int) Math.round(30 * similarity);
        total += titleScore;
        reasons.add("标题关键词重合度 " + Math.round(similarity * 100) + "% +" + titleScore);

        if (same(a.getLocation(), b.getLocation())) {
            total += 15;
            reasons.add("地点相同（" + a.getLocation() + "）+15");
        } else {
            reasons.add("地点不同（" + nvl(a.getLocation()) + " / " + nvl(b.getLocation()) + "）+0");
        }

        if (a.getHappenTime() == null || b.getHappenTime() == null) {
            reasons.add("时间未知，不计分");
        } else {
            Duration elapsed = Duration.between(a.getHappenTime(), b.getHappenTime()).abs();
            int timeScore = 0;
            if (elapsed.compareTo(Duration.ofHours(24)) <= 0) {
                timeScore = 10;
            } else if (elapsed.compareTo(Duration.ofHours(72)) <= 0) {
                timeScore = 5;
            }
            total += timeScore;
            double hours = elapsed.toSeconds() / 3600.0;
            reasons.add("时间相差 " + String.format(Locale.ROOT, "%.1f", hours) + " 小时 +" + timeScore);
        }

        String firstColor = knownColor(a.getColor());
        String secondColor = knownColor(b.getColor());
        if (firstColor == null || secondColor == null) {
            reasons.add("颜色未知，不计分");
        } else if (firstColor.equals(secondColor)) {
            total += 10;
            reasons.add("颜色相同（" + a.getColor() + "）+10");
        } else {
            reasons.add("颜色不同（" + a.getColor() + " / " + b.getColor() + "），不计分");
        }

        return new ScoreResult(total, reasons);
    }

    public static double titleSimilarity(String t1, String t2) {
        Set<String> a = tokens(t1);
        Set<String> b = tokens(t2);
        if (a.isEmpty() || b.isEmpty()) {
            return 0;
        }
        int intersect = 0;
        for (String token : a) {
            if (b.contains(token)) {
                intersect++;
            }
        }
        return (double) intersect / Math.min(a.size(), b.size());
    }

    static Set<String> tokens(String title) {
        Set<String> tokens = new LinkedHashSet<>();
        if (isBlank(title)) {
            return tokens;
        }
        Matcher cjk = CJK.matcher(title);
        while (cjk.find()) {
            String run = cjk.group();
            if (run.length() == 1) {
                tokens.add(run);
                continue;
            }
            for (int i = 0; i + 1 < run.length(); i++) {
                tokens.add(run.substring(i, i + 2));
            }
        }
        Matcher word = WORD.matcher(title.toLowerCase(Locale.ROOT));
        while (word.find()) {
            tokens.add(word.group());
        }
        return tokens;
    }

    private static String knownColor(String value) {
        if (isBlank(value)) {
            return null;
        }
        String normalized = value.strip().toLowerCase(Locale.ROOT);
        return UNKNOWN_COLORS.contains(normalized) ? null : normalized;
    }

    private static boolean same(String a, String b) {
        return !isBlank(a) && !isBlank(b) && a.trim().equalsIgnoreCase(b.trim());
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String nvl(String s) {
        return s == null ? "空" : s;
    }

    public static class ScoreResult {
        public final int score;
        public final List<String> reasons;

        public ScoreResult(int score, List<String> reasons) {
            this.score = score;
            this.reasons = reasons;
        }
    }
}
