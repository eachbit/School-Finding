package com.project.vo;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.time.LocalDate;

@Data
@Schema(description = "一天内发布的拾物及截至查询时已交接的拾物")
public class FoundTrendVO {
    @JsonProperty("date")
    private LocalDate publicationDate;
    private long publishedCount;
    private long completedCount;
}
