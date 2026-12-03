package com.project.mapper;

import com.project.pojo.ClaimEvidence;
import org.apache.ibatis.annotations.Param;

public interface ClaimEvidenceMapper {
    int insert(@Param("evidence") ClaimEvidence evidence, @Param("ownerId") long ownerId);

    String lockAvailable(@Param("id") String id, @Param("ownerId") long ownerId);

    int attach(@Param("id") String id, @Param("ownerId") long ownerId, @Param("claimId") long claimId);

    ClaimEvidence selectReadable(@Param("id") String id, @Param("viewerId") long viewerId, @Param("admin") boolean admin);
}
