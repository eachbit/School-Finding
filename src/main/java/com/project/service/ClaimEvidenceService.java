package com.project.service;

import com.project.auth.LoginUser;
import com.project.auth.UserContext;
import com.project.common.BizException;
import com.project.common.Statuses;
import com.project.mapper.ClaimEvidenceMapper;
import com.project.pojo.ClaimEvidence;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class ClaimEvidenceService {
    private static final Pattern ID = Pattern.compile("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}");

    private static final String UNAVAILABLE = "凭证不存在、已用于其他申请或不属于当前用户，请重新上传";

    private final ClaimEvidenceMapper mapper;

    public ClaimEvidenceService(ClaimEvidenceMapper mapper) {
        this.mapper = mapper;
    }

    public String upload(MultipartFile file) {
        long ownerId = UserContext.require().getId();
        ClaimEvidence evidence = new ClaimEvidence();
        evidence.setId(UUID.randomUUID().toString());
        try {
            ImageUpload upload = ImageUpload.read(file);
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (var output = new MemoryCacheImageOutputStream(bytes)) {
                if (!ImageIO.write(upload.image(), upload.format(), output)) {
                    throw new IOException("No image writer available");
                }
            }
            evidence.setContentType("image/" + upload.format());
            evidence.setContent(bytes.toByteArray());
        } catch (IOException e) {
            throw BizException.of400("无法读取凭证图片，请重新选择 JPEG 或 PNG 图片");
        }
        mapper.insert(evidence, ownerId);
        return evidence.getId();
    }

    public void lockForSubmission(String evidenceId, long applicantId) {
        if (evidenceId != null && (!ID.matcher(evidenceId).matches()
                || mapper.lockAvailable(evidenceId, applicantId) == null)) {
            throw BizException.of400(UNAVAILABLE);
        }
    }

    public void attach(String evidenceId, long applicantId, long claimId) {
        if (evidenceId != null && mapper.attach(evidenceId, applicantId, claimId) != 1) {
            throw BizException.of400(UNAVAILABLE);
        }
    }

    public ClaimEvidence findReadable(String evidenceId) {
        LoginUser me = UserContext.require();
        if (!ID.matcher(evidenceId).matches()) {
            return null;
        }
        return mapper.selectReadable(evidenceId, me.getId(), Statuses.isAdmin(me.getRole()));
    }
}
