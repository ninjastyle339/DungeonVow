import { useCallback, useState, useEffect } from "react";
import { getParty, type PartyPayload } from "./api";

export function useParty(enabled: boolean) {
    const [data, setData] = useState<PartyPayload | null>(null);


    const refresh = useCallback(async () => {
        try {
            setData(await getParty());
        } catch {

        }
    }, []);
    useEffect(() => {
        if (enabled) refresh();
        else setData(null);
    }, [enabled, refresh]);

    return { data, refresh };
}