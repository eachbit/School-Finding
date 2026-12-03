package com.project.common;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.regex.Pattern;

public final class DateRange {

    private static final Pattern DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");
    private static final LocalDate LAST_DATABASE_DAY = LocalDate.of(9999, 12, 31);

    private final LocalDateTime startInclusive;
    private final LocalDateTime endExclusive;

    private DateRange(LocalDate start, LocalDate end) {
        startInclusive = start == null ? null : start.atStartOfDay();
        endExclusive = end == null || end.equals(LAST_DATABASE_DAY) ? null : end.plusDays(1).atStartOfDay();
    }

    public static DateRange parse(String startDate, String endDate) {
        LocalDate start = parseDate(startDate, "startDate");
        LocalDate end = parseDate(endDate, "endDate");
        if (start != null && end != null && start.isAfter(end)) {
            throw new InvalidDateException("开始日期不能晚于结束日期");
        }
        return new DateRange(start, end);
    }

    public LocalDateTime getStartInclusive() {
        return startInclusive;
    }

    public LocalDateTime getEndExclusive() {
        return endExclusive;
    }

    private static LocalDate parseDate(String value, String parameter) {
        if (value == null) {
            return null;
        }
        if (DATE.matcher(value).matches()) {
            try {
                LocalDate date = LocalDate.parse(value);
                if (date.getYear() >= 1000) {
                    return date;
                }
            } catch (DateTimeParseException ignored) {
                // 统一提示所需格式和有效日期范围。
            }
        }
        throw new InvalidDateException(parameter + " 必须是 YYYY-MM-DD 格式的有效日期，年份范围为 1000–9999");
    }

    public static final class InvalidDateException extends RuntimeException {
        private InvalidDateException(String message) {
            super(message);
        }
    }
}
