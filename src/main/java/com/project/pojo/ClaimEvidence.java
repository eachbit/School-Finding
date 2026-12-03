package com.project.pojo;

import lombok.Data;

@Data
public class ClaimEvidence {
    private String id;
    private String contentType;
    private byte[] content;
}
