import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/**
 * An AI assistant that a user connected over MCP (see `assistants/oauthServer.ts`).
 * It holds no token in plain text, only hashes.
 */
@Entity()
export class AssistantConnection {
  @PrimaryColumn({ type: "text" })
  declare id: string;

  @Column({ type: "real", default: () => "unixepoch('subsec')" })
  declare created_at: number;

  @Column({ type: "real", default: () => "unixepoch('subsec')" })
  declare updated_at: number;

  @Column({ type: "text" })
  declare user_name: string;

  @Column({ type: "text" })
  declare client_id: string;

  @Column({ type: "text" })
  declare client_name: string;

  /** Whether the user also allowed the assistant to create and change data, not only to read it. */
  @Column({ type: "boolean", default: false })
  declare can_write: boolean;

  /** Of the user's name and password: a new password disconnects the assistant. */
  @Column({ type: "text" })
  declare credentials_hash: string;

  @Index("IDX_assistant_connection_refresh_token_hash_unique", { unique: true })
  @Column({ type: "text" })
  declare refresh_token_hash: string;

  /** The refresh token before the current one, to notice when it is used again. */
  @Index("IDX_assistant_connection_previous_refresh_token_hash_unique", { unique: true })
  @Column({ type: "text", nullable: true })
  declare previous_refresh_token_hash: string | null;

  /** When the current refresh token was issued, in Unix seconds like the following columns. */
  @Column({ type: "real" })
  declare last_refresh: number;

  @Column({ type: "real" })
  declare last_use: number;

  @Column({ type: "real" })
  declare valid_until: number;
}
