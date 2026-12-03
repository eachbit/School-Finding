package com.project.web;

import com.project.common.BizException;
import com.project.common.Result;
import com.project.pojo.ClaimEvidence;
import com.project.service.ClaimEvidenceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartHttpServletRequest;

import java.util.Map;

@RestController
@RequestMapping("/api/claim-evidence")
public class ClaimEvidenceController {
    private final ClaimEvidenceService service;

    public ClaimEvidenceController(ClaimEvidenceService service) {
        this.service = service;
    }

    @Operation(summary = "上传一张认领凭证图片（file，JPEG/PNG，最多 5 MB）",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(required = true,
                    content = @Content(mediaType = MediaType.MULTIPART_FORM_DATA_VALUE,
                            schema = @Schema(implementation = EvidenceUploadForm.class))))
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Result<Map<String, String>> upload(MultipartHttpServletRequest request) {
        var files = request.getFiles("file");
        if (request.getMultiFileMap().size() != 1 || files.size() != 1) {
            throw BizException.of400("请在 file 字段上传一张认领凭证图片");
        }
        return Result.ok(Map.of("evidenceId", service.upload(files.get(0))));
    }

    record EvidenceUploadForm(
            @Schema(type = "string", format = "binary", requiredMode = Schema.RequiredMode.REQUIRED) String file) {
    }

    @Operation(summary = "读取认领凭证图片（仅上传者及关联认领的管理员）")
    @GetMapping("/{id}")
    public ResponseEntity<byte[]> image(@PathVariable String id) {
        ClaimEvidence evidence = service.findReadable(id);
        if (evidence == null) {
            return ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build();
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(evidence.getContentType()))
                .body(evidence.getContent());
    }
}
