import {DrawingUtils} from "../utils/DrawingUtils.js";

export class PlayersDrawing extends DrawingUtils {
    invalidate(_context, _players) {
        // Disabled: positions are encrypted, all players render at (0,0)
        // TODO: Re-enable when position decryption is implemented
        return;
    }
}
