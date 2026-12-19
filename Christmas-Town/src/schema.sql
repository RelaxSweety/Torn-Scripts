CREATE TABLE IF NOT EXISTS devices (
 id TEXT PRIMARY KEY CHECK(length(id)=24),
 approved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS observations (
 device TEXT NOT NULL REFERENCES devices(id),
 x INTEGER NOT NULL, y INTEGER NOT NULL,
 fingerprint TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
 kind TEXT NOT NULL, received TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (device,x,y,fingerprint,width,height,kind)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS coordinates ON observations(x,y);
CREATE INDEX IF NOT EXISTS graphics ON observations(fingerprint,kind);
CREATE TABLE IF NOT EXISTS publication (
 slot INTEGER PRIMARY KEY CHECK(slot=1), sha TEXT NOT NULL, updated TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document))
);
CREATE VIEW IF NOT EXISTS published_cells AS
 SELECT json_extract(value,'$[0]') x,json_extract(value,'$[1]') y,
 json_extract(value,'$[2]') terrain,json_extract(value,'$[5]') walk,
 json_extract(value,'$[7]') status FROM publication,json_each(document,'$.tiles');
CREATE VIEW IF NOT EXISTS fingerprints AS
 SELECT fingerprint,kind,width,height,count(*) evidence FROM observations
 WHERE fingerprint<>'' GROUP BY fingerprint,kind,width,height;
CREATE VIEW IF NOT EXISTS review AS
 WITH grouped AS (SELECT x,y,group_concat(DISTINCT kind) kinds,
 count(DISTINCT device) devices,max(kind IN ('Visit','Step','Corridor')) passable,
 max(kind IN ('Wall','Obstacle')) blocked,
 count(DISTINCT CASE WHEN kind IN ('Wall','Obstacle','Corridor','Possible exit') THEN kind END) labels,
 max(width>1 OR height>1) large FROM observations GROUP BY x,y)
 SELECT g.*,p.terrain,p.status,
 CASE WHEN labels>1 OR (passable AND (blocked OR walk=0)) OR (blocked AND walk=1)
 OR p.status='conflict' OR (p.terrain='wall' AND instr(kinds,'Obstacle')>0)
 OR (p.terrain='obstacle' AND instr(kinds,'Wall')>0) THEN 'conflict'
 WHEN large THEN 'footprint' WHEN p.x IS NULL THEN 'new' ELSE 'existing' END assessment
 FROM grouped g LEFT JOIN published_cells p USING(x,y);
CREATE TABLE IF NOT EXISTS portal_events (
 device TEXT NOT NULL REFERENCES devices(id), event_id TEXT NOT NULL,
 x INTEGER NOT NULL CHECK(x BETWEEN 0 AND 1000),
 y INTEGER NOT NULL CHECK(y BETWEEN -499 AND 500),
 direction TEXT NOT NULL CHECK(direction IN ('PortalEntry','PortalExit')),
 received TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 visible INTEGER NOT NULL DEFAULT 1 CHECK(visible IN (0,1)),
 PRIMARY KEY(device,event_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS visible_portals ON portal_events(visible,x,y);

-- The reviewed GitHub document stays intact. Cache only the public terrain delta.
CREATE TABLE IF NOT EXISTS automatic_map (
 slot INTEGER PRIMARY KEY CHECK(slot=1), generation INTEGER NOT NULL DEFAULT 0,
 applied INTEGER NOT NULL DEFAULT -1, base_sha TEXT, revision TEXT,
 updated TEXT, layers TEXT, tiles TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tiles))
);
INSERT OR IGNORE INTO automatic_map(slot) VALUES(1);
CREATE TRIGGER IF NOT EXISTS terrain_insert AFTER INSERT ON observations BEGIN
 UPDATE automatic_map SET generation=generation+1 WHERE slot=1;
END;
CREATE TRIGGER IF NOT EXISTS terrain_delete AFTER DELETE ON observations BEGIN
 UPDATE automatic_map SET generation=generation+1 WHERE slot=1;
END;
CREATE TRIGGER IF NOT EXISTS terrain_update AFTER UPDATE ON observations BEGIN
 UPDATE automatic_map SET generation=generation+1 WHERE slot=1;
END;
