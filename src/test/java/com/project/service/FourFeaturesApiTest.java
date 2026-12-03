package com.project.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.project.auth.LoginUser;
import com.project.auth.TokenStore;
import com.project.common.Statuses;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FourFeaturesApiTest {
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TokenStore tokens;

    private final List<Long> itemIds = new ArrayList<>();
    private final List<Long> userIds = new ArrayList<>();
    private final List<String> issuedTokens = new ArrayList<>();
    private String owner;
    private String applicant;
    private String admin;
    private String title;

    @BeforeEach
    void setUp() {
        assertTrue(jdbc.queryForObject("SELECT DATABASE()", String.class).endsWith("_test"));
        owner = createUser(Statuses.ROLE_STUDENT);
        applicant = createUser(Statuses.ROLE_STUDENT);
        admin = createUser(Statuses.ROLE_ADMIN);
        title = "four-features-" + UUID.randomUUID();
    }

    @AfterEach
    void cleanup() {
        if (jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.tables
                WHERE table_schema = DATABASE() AND table_name = 'claim_evidence'
                """, Integer.class) > 0) {
            userIds.forEach(id -> jdbc.update("DELETE FROM claim_evidence WHERE owner_id = ?", id));
        }
        for (Long id : itemIds) {
            jdbc.update("DELETE FROM op_log WHERE target_type = 'CLAIM' AND target_id IN (SELECT id FROM claim WHERE item_id = ?)", id);
            jdbc.update("DELETE FROM op_log WHERE target_type = 'ITEM' AND target_id = ?", id);
            jdbc.update("DELETE FROM claim WHERE item_id = ?", id);
            jdbc.update("DELETE FROM item WHERE id = ?", id);
        }
        userIds.forEach(id -> jdbc.update("DELETE FROM sys_user WHERE id = ?", id));
        issuedTokens.forEach(tokens::remove);
    }

    @Test
    void itemDatesUseHappenTimeWithInclusiveBoundsAndStablePagination() throws Exception {
        long first = item("FOUND", "PUBLIC", "2026-02-02 00:00:00", "2026-04-09");
        long last = item("LOST", "PUBLIC", "2026-02-03 23:59:59", "2026-04-09");
        item("FOUND", "PUBLIC", "2026-02-01 23:59:59", "2026-04-09");
        item("FOUND", "PUBLIC", "2026-02-04 00:00:00", "2026-04-09");
        item("FOUND", "PENDING", "2026-02-02 10:00:00", "2026-04-09");

        JsonNode page = ok(get("/api/items").param("keyword", title).param("startDate", "2026-02-02")
                .param("endDate", "2026-02-03").param("size", "1"), applicant);
        assertEquals(2, page.path("total").asInt());
        assertEquals(last, page.path("records").get(0).path("id").asLong());
        page = ok(get("/api/items").param("keyword", title).param("startDate", "2026-02-02")
                .param("endDate", "2026-02-03").param("size", "1").param("page", "2"), applicant);
        assertEquals(first, page.path("records").get(0).path("id").asLong());
        assertEquals(3, ok(get("/api/items").param("keyword", title).param("startDate", "2026-02-02"), applicant)
                .path("total").asInt());
        assertEquals(3, ok(get("/api/items").param("keyword", title).param("endDate", "2026-02-03"), applicant)
                .path("total").asInt());
    }

    @Test
    void invalidDatesReturn400OnBothEndpoints() throws Exception {
        for (String path : List.of("/api/items", "/api/admin/statistics")) {
            for (String invalid : List.of("2026-02-29", "2026-2-02", "2026-04-01 00:00:00")) {
                mvc.perform(get(path).header("Authorization", admin).param("startDate", invalid))
                        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(400));
            }
            mvc.perform(get(path).header("Authorization", admin).param("startDate", "2026-04-02")
                            .param("endDate", "2026-04-01"))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(400));
        }
    }

    @Test
    void foundStatisticsGroupByOriginalPublishDateAndDeduplicateHistoricClaimsAndReviews() throws Exception {
        long handed = item("FOUND", "CLAIMED", "2026-01-10 10:00:00", "2026-05-05");
        claim(handed, "HANDED");
        claim(handed, "HANDED");
        long reopened = item("FOUND", "PENDING", "2026-01-10 10:00:00", "2026-05-05");
        review(reopened, "审核通过：");
        review(reopened, "审核通过：再次开放");
        review(reopened, "审核驳回：再补充材料");
        claim(reopened, "REVOKED");
        long publicFound = item("FOUND", "PUBLIC", "2026-01-10 10:00:00", "2026-05-06");
        claim(publicFound, "APPROVED");
        item("FOUND", "REJECTED", "2026-01-10 10:00:00", "2026-05-06");
        item("LOST", "PUBLIC", "2026-01-10 10:00:00", "2026-05-06");
        item("FOUND", "CLOSED", "2026-01-10 10:00:00", "2026-05-07");

        JsonNode data = ok(get("/api/admin/statistics").param("startDate", "2026-05-05")
                .param("endDate", "2026-05-06"), admin);
        assertEquals(3, data.path("eligibleFoundCount").asInt());
        assertEquals(1, data.path("completedFoundCount").asInt());
        assertEquals(33.33, data.path("completionRate").asDouble());
        assertEquals(json.readTree("""
                [{"date":"2026-05-05","publishedCount":2,"completedCount":1},
                 {"date":"2026-05-06","publishedCount":1,"completedCount":0}]
                """), data.path("trend"));
        assertEquals(1, data.path("publicFoundCount").asInt());
        assertEquals(1, data.path("claimedFoundCount").asInt());
        assertEquals(4, ok(get("/api/admin/statistics").param("startDate", "2026-05-05"), admin)
                .path("eligibleFoundCount").asInt());
        assertEquals(2, ok(get("/api/admin/statistics").param("endDate", "2026-05-05"), admin)
                .path("eligibleFoundCount").asInt());
        JsonNode empty = ok(get("/api/admin/statistics").param("endDate", "1900-01-01"), admin);
        assertTrue(empty.path("completionRate").isNull());
        assertEquals(0, empty.path("eligibleFoundCount").asInt());
        assertTrue(empty.path("trend").isArray());
        assertEquals(0, empty.path("trend").size());
    }

    @Test
    void reopenedItemTypeEditsDoNotReclassifyThePreviousPublication() throws Exception {
        for (String oldType : List.of("LOST", "FOUND")) {
            long item = item(oldType, "PENDING", "2026-01-10 10:00:00", "2026-06-01");
            assertEquals(0, request(post("/api/admin/items/{id}/review", item), admin, Map.of("pass", true))
                    .path("code").asInt());
            assertEquals(0, request(post("/api/items/{id}/close", item), owner, null).path("code").asInt());
            assertEquals(0, request(post("/api/items/{id}/reopen", item), owner, null).path("code").asInt());
            String newType = "LOST".equals(oldType) ? "FOUND" : "LOST";
            var updated = request(put("/api/items/{id}", item), owner, Map.of(
                    "type", newType, "title", title, "description", "说明", "category", "雨具",
                    "location", "图书馆", "happenTime", "2026-01-10 10:00:00", "contact", "123"));
            assertEquals(0, updated.path("code").asInt(), updated.toString());
            int expected = "FOUND".equals(oldType) ? 1 : 0;
            assertEquals(expected, ok(get("/api/admin/statistics").param("startDate", "2026-06-01"),
                    admin).path("eligibleFoundCount").asInt());
        }
    }

    @Test
    void evidenceAccessIsRestrictedAndEvidenceCanBeAttachedOnlyOnce() throws Exception {
        byte[] png = image("png");
        MockMultipartFile file = new MockMultipartFile("file", "photo.png", "image/png", png);
        String id = ok(multipart("/api/claim-evidence").file(file), applicant).path("evidenceId").asText();
        assertFalse(id.isBlank());
        mvc.perform(get("/api/claim-evidence/{id}", id)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/claim-evidence/{id}", id).header("Authorization", admin))
                .andExpect(status().isNotFound());

        long item = item("FOUND", "PUBLIC", "2026-01-10 10:00:00", "2026-05-05");
        long otherItem = item("FOUND", "PUBLIC", "2026-01-10 10:00:00", "2026-05-05");
        var body = Map.of("proof", "拥有该物品的具体证明", "evidenceId", id);
        assertEquals(400, request(post("/api/items/{id}/claims", item), createUser(Statuses.ROLE_STUDENT), body)
                .path("code").asInt());
        JsonNode submitted = request(post("/api/items/{id}/claims", item), applicant, body);
        assertEquals(0, submitted.path("code").asInt(), submitted.toString());
        long claimId = submitted.path("data").path("id").asLong();
        assertEquals(id, submitted.path("data").path("evidenceId").asText());
        assertEquals(id, ok(get("/api/admin/claims/{id}", claimId), admin).path("evidenceId").asText());
        assertEquals(id, ok(get("/api/me/claims"), applicant).get(0).path("evidenceId").asText());

        for (String permitted : List.of(applicant, admin)) {
            mvc.perform(get("/api/claim-evidence/{id}", id).header("Authorization", permitted)
                            .accept(MediaType.IMAGE_PNG, MediaType.IMAGE_JPEG))
                    .andExpect(status().isOk()).andExpect(content().contentType(MediaType.IMAGE_PNG))
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"));
        }
        mvc.perform(get("/api/claim-evidence/{id}", id).header("Authorization", owner)
                        .accept(MediaType.IMAGE_PNG, MediaType.IMAGE_JPEG))
                .andExpect(status().isNotFound());
        mvc.perform(get("/uploads/{id}.png", id)).andExpect(result ->
                assertFalse(MediaType.IMAGE_PNG_VALUE.equals(result.getResponse().getContentType())));
        assertEquals(400, request(post("/api/items/{id}/claims", otherItem), applicant, body).path("code").asInt());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM claim WHERE item_id = ?", Integer.class, otherItem));
        JsonNode legacy = request(post("/api/items/{id}/claims", otherItem), applicant, Map.of("proof", "文字证明"));
        assertEquals(0, legacy.path("code").asInt(), legacy.toString());
        assertTrue(legacy.path("data").path("evidenceId").isNull());
    }

    @Test
    void parallelSubmissionsCannotReuseOneEvidenceId() throws Exception {
        String id = ok(multipart("/api/claim-evidence").file("file", image("png")), applicant)
                .path("evidenceId").asText();
        long firstItem = item("FOUND", "PUBLIC", "2026-01-10 10:00:00", "2026-05-05");
        long secondItem = item("FOUND", "PUBLIC", "2026-01-10 10:00:00", "2026-05-05");
        var body = Map.of("proof", "文字凭证", "evidenceId", id);
        var start = new CountDownLatch(1);
        var executor = Executors.newFixedThreadPool(2);
        try {
            var first = executor.submit(() -> {
                start.await();
                return request(post("/api/items/{id}/claims", firstItem), applicant, body).path("code").asInt();
            });
            var second = executor.submit(() -> {
                start.await();
                return request(post("/api/items/{id}/claims", secondItem), applicant, body).path("code").asInt();
            });
            start.countDown();
            int firstCode = first.get(15, TimeUnit.SECONDS);
            int secondCode = second.get(15, TimeUnit.SECONDS);
            assertEquals(List.of(0, 400), java.util.stream.Stream.of(firstCode, secondCode).sorted().toList());
            assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM claim WHERE item_id IN (?, ?)",
                    Integer.class, firstItem, secondItem));
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void openApiDescribesTheMultipartEvidenceFile() throws Exception {
        var response = mvc.perform(get("/v3/api-docs")).andExpect(status().isOk()).andReturn().getResponse();
        JsonNode document = json.readTree(response.getContentAsByteArray());
        assertEquals("binary", document.at("/components/schemas/EvidenceUploadForm/properties/file/format").asText());
        assertTrue(document.at("/paths/~1api~1claim-evidence/post/requestBody/content/multipart~1form-data").isObject());
    }

    @Test
    void evidenceAcceptsOnlyOneDecodableJpegOrPngWithinFiveMiB() throws Exception {
        assertFalse(ok(multipart("/api/claim-evidence").file("file", image("jpeg")), applicant)
                .path("evidenceId").asText().isBlank());
        var png = new MockMultipartFile("file", "photo.png", "image/png", image("png"));
        for (var request : List.of(
                multipart("/api/claim-evidence").file(png).file(png),
                multipart("/api/claim-evidence").file("file", new byte[0]),
                multipart("/api/claim-evidence").file("file", new byte[5 * 1024 * 1024 + 1]),
                multipart("/api/claim-evidence").file(new MockMultipartFile("file", "fake.jpg", "image/jpeg", new byte[]{1, 2, 3})),
                multipart("/api/claim-evidence").file(new MockMultipartFile("file", "fake.png", "image/png", image("gif"))))) {
            assertEquals(400, request(request, applicant, null).path("code").asInt());
        }
    }

    @Test
    void defaultMatchThresholdIsReturnedWithoutChangingListShape() throws Exception {
        assertEquals(60, ok(get("/api/items/match-config"), owner).path("minScore").asInt());
        long source = item("FOUND", "PUBLIC", "2026-01-10 10:00:00", "2026-05-05");
        assertTrue(ok(get("/api/items/{id}/matches", source), owner).isArray());
    }

    private long item(String type, String status, String happenTime, String createdDate) {
        jdbc.update("""
                INSERT INTO item (type, title, description, category, location, happen_time, contact, status, publisher_id, created_at)
                VALUES (?, ?, '说明', '雨具', '图书馆', ?, '123', ?, ?, ?)
                """, type, title, happenTime, status, userIds.get(0), createdDate + " 12:00:00");
        Long id = jdbc.queryForObject("SELECT MAX(id) FROM item WHERE title = ?", Long.class, title);
        itemIds.add(id);
        return id;
    }

    private void review(long itemId, String opinion) {
        jdbc.update("""
                INSERT INTO op_log (operator_id, operator_name, action, target_type, target_id, opinion)
                VALUES (?, 'admin', 'ITEM_REVIEW', 'ITEM', ?, ?)
                """, userIds.get(2), itemId, opinion);
    }

    private void claim(long itemId, String status) {
        jdbc.update("INSERT INTO claim (item_id, applicant_id, proof, status) VALUES (?, ?, 'proof', ?)",
                itemId, userIds.get(1), status);
    }

    private String createUser(String role) {
        String username = "four_" + UUID.randomUUID().toString().replace("-", "");
        jdbc.update("INSERT INTO sys_user(username, password, role) VALUES (?, 'unused', ?)", username, role);
        Long id = jdbc.queryForObject("SELECT id FROM sys_user WHERE username = ?", Long.class, username);
        userIds.add(id);
        String token = tokens.issue(new LoginUser(id, username, role));
        issuedTokens.add(token);
        return token;
    }

    private JsonNode ok(MockHttpServletRequestBuilder builder, String token) throws Exception {
        JsonNode response = request(builder, token, null);
        assertEquals(0, response.path("code").asInt(), response.toString());
        return response.path("data");
    }

    private JsonNode request(MockHttpServletRequestBuilder builder, String token, Object body) throws Exception {
        builder.header("Authorization", token);
        if (body != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return json.readTree(mvc.perform(builder).andReturn().getResponse().getContentAsByteArray());
    }

    private byte[] image(String format) throws Exception {
        var bytes = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), format, bytes));
        return bytes.toByteArray();
    }
}
