import { Column, Entity, PrimaryColumn } from "typeorm";

/**
 * The device of the latest page load of a user, which the frontend reports once per page load.
 * `created_at` is the first page load and `updated_at` the latest.
 */
@Entity()
export class LastPageLoad {
  @PrimaryColumn({ type: "text" })
  declare user_name: string;

  @Column({ type: "real", default: () => "unixepoch('subsec')" })
  declare created_at: number;

  @Column({ type: "real", default: () => "unixepoch('subsec')" })
  declare updated_at: number;

  /** As read from the user agent, e.g. `mobile`; null if the user agent does not tell. */
  @Column({ type: "text", nullable: true })
  declare device_type: string | null;

  @Column({ type: "text", nullable: true })
  declare os: string | null;

  @Column({ type: "text", nullable: true })
  declare browser: string | null;

  @Column({ type: "integer" })
  declare screen_width: number;

  @Column({ type: "integer" })
  declare screen_height: number;

  @Column({ type: "integer" })
  declare window_width: number;

  @Column({ type: "integer" })
  declare window_height: number;

  @Column({ type: "real" })
  declare pixel_ratio: number;

  @Column({ type: "integer" })
  declare touch_points: number;

  @Column({ type: "text", nullable: true })
  declare user_agent: string | null;
}
