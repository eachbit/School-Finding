-- 为已有版本补充公开照片和私有凭证结构，保留业务数据。须在已选择的数据库中执行。
SET @image_column_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'item' AND COLUMN_NAME = 'image_url');
SET @image_migration = IF(@image_column_exists = 0,
    'ALTER TABLE item ADD COLUMN image_url VARCHAR(255) DEFAULT NULL COMMENT ''物品照片地址''',
    'SELECT 1');
PREPARE image_statement FROM @image_migration;
EXECUTE image_statement;
DEALLOCATE PREPARE image_statement;

CREATE TABLE IF NOT EXISTS uploaded_image
(
    filename VARCHAR(64) NOT NULL,
    owner_id BIGINT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (filename),
    KEY idx_uploaded_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='真实图片文件及上传者';

CREATE TABLE IF NOT EXISTS claim_evidence
(
    id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    owner_id     BIGINT       NOT NULL,
    claim_id     BIGINT       DEFAULT NULL,
    content_type VARCHAR(16)  NOT NULL,
    content      LONGBLOB     NOT NULL,
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_evidence_claim (claim_id),
    KEY idx_evidence_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='私有认领凭证及其申请关联';

-- 旧版操作日志的物品类型未知，新审核通过时记录该类型。
SET @log_item_type_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'op_log' AND COLUMN_NAME = 'item_type');
SET @log_item_type_migration = IF(@log_item_type_exists = 0,
    'ALTER TABLE op_log ADD COLUMN item_type VARCHAR(16) DEFAULT NULL COMMENT ''审核公开时的物品类型''', 'SELECT 1');
PREPARE log_item_type_statement FROM @log_item_type_migration;
EXECUTE log_item_type_statement;
DEALLOCATE PREPARE log_item_type_statement;

-- 旧应用可继续读写原表。重复执行时已有索引和凭证会保留。
SET @item_date_index_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'item' AND INDEX_NAME = 'idx_item_type_created');
SET @item_date_migration = IF(@item_date_index_exists = 0,
    'ALTER TABLE item ADD INDEX idx_item_type_created (type, created_at)', 'SELECT 1');
PREPARE item_date_statement FROM @item_date_migration;
EXECUTE item_date_statement;
DEALLOCATE PREPARE item_date_statement;

SET @log_target_index_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'op_log' AND INDEX_NAME = 'idx_log_target_action');
SET @log_target_migration = IF(@log_target_index_exists = 0,
    'ALTER TABLE op_log ADD INDEX idx_log_target_action (target_type, target_id, action)', 'SELECT 1');
PREPARE log_target_statement FROM @log_target_migration;
EXECUTE log_target_statement;
DEALLOCATE PREPARE log_target_statement;
